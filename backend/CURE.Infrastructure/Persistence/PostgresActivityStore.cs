using System.Data;
using CURE.Application.Engagement;
using CURE.Domain.Engagement;
using CURE.Domain.Shared;
using Dapper;
using System.Security.Cryptography;
using System.Text.Json;

namespace CURE.Infrastructure.Persistence;

/// <summary>
/// Postgres-backed implementation of <see cref="IActivityStore"/>.
///
/// Every write happens inside a transaction that:
///   1. Loads the activity aggregate and enforces the domain invariants.
///   2. Persists the mutated row with an optimistic-lock version bump.
///   3. Appends a row to <c>audit_events</c> in the same transaction,
///      guaranteeing the audit trail and the data row are always in sync.
///
/// Timeline reads hit <c>customer_timeline_view</c> — a SQL UNION view that
/// merges activities, opportunity stage history, and audit events into a
/// single keyset-paginated cursor ordered newest-first.
/// </summary>
public sealed class PostgresActivityStore(PostgresConnectionFactory connectionFactory) : IActivityStore
{
    // ── Log ───────────────────────────────────────────────────────────────────

    public async Task<ActivityDto> LogActivityAsync(
        Guid tenantId,
        Guid actorId,
        string requestId,
        string idempotencyKey,
        LogActivityCommand command,
        CancellationToken ct)
    {
        await using var conn = await connectionFactory.OpenForTenantAsync(tenantId, ct);
        await using var tx   = await conn.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);

        var payloadHash = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(command)));
        await conn.ExecuteAsync(new CommandDefinition(
            "SELECT pg_advisory_xact_lock(hashtextextended(@LockKey, 0));",
            new { LockKey = $"{tenantId:N}:{idempotencyKey}" },
            transaction: tx,
            cancellationToken: ct));

        // The lock makes lookup-then-insert safe for concurrent retries with the same key.
        var existing = await conn.QueryRecordSingleOrDefaultAsync<ActivityDto>(
            new CommandDefinition(
                """
                SELECT a.id AS Id, a.tenant_id AS TenantId, a.activity_type AS Type,
                       a.status AS Status, a.subject AS Subject, a.notes AS Notes,
                       a.scheduled_at AS ScheduledAt, a.completed_at AS CompletedAt,
                       a.duration_minutes AS DurationMinutes, a.outcome AS Outcome,
                       a.linked_customer_id AS LinkedCustomerId,
                       a.linked_contact_id AS LinkedContactId,
                       a.linked_opportunity_id AS LinkedOpportunityId,
                       a.owner_id AS OwnerId,
                       a.created_at AS CreatedAt, a.updated_at AS UpdatedAt,
                       a.version AS Version
                FROM activities a
                WHERE a.tenant_id = @TenantId AND a.idempotency_key = @IdempotencyKey
                LIMIT 1;
                """,
                new { TenantId = tenantId, IdempotencyKey = idempotencyKey },
                transaction: tx, cancellationToken: ct));

        if (existing is not null)
        {
            var existingHash = await conn.QuerySingleAsync<string>(
                new CommandDefinition(
                    "SELECT idempotency_payload_hash FROM activities WHERE tenant_id = @TenantId AND id = @ActivityId;",
                    new { TenantId = tenantId, ActivityId = existing.Id },
                    transaction: tx,
                    cancellationToken: ct));
            if (!string.Equals(existingHash, payloadHash, StringComparison.Ordinal))
            {
                throw new DomainException(
                    ErrorCodes.IdempotencyKeyReused,
                    "This idempotency key was already used with different activity details.");
            }

            await tx.RollbackAsync(ct);
            return existing;
        }

        var domainType = (ActivityType)(int)command.Type;
        var activity   = Activity.Log(
            tenantId:            tenantId,
            type:                domainType,
            subject:             command.Subject,
            notes:               command.Notes,
            scheduledAt:         command.ScheduledAt,
            durationMinutes:     command.DurationMinutes,
            linkedCustomerId:    command.LinkedCustomerId,
            linkedContactId:     command.LinkedContactId,
            linkedOpportunityId: command.LinkedOpportunityId,
            ownerId:             actorId,
            actorId:             actorId,
            now:                 DateTimeOffset.UtcNow);

        const string insertSql =
            """
            INSERT INTO activities (
                id, tenant_id, idempotency_key, idempotency_payload_hash,
                type, activity_type, status, subject, description, notes, customer_id,
                scheduled_at, duration_minutes, outcome,
                linked_customer_id, linked_contact_id, linked_opportunity_id,
                owner_id, created_at, created_by, updated_at, updated_by, version)
            VALUES (
                @Id, @TenantId, @IdempotencyKey, @PayloadHash,
                @Type, @Type, @Status, @Subject, @Notes, @Notes, @LinkedCustomerId,
                @ScheduledAt, @DurationMinutes, NULL,
                @LinkedCustomerId, @LinkedContactId, @LinkedOpportunityId,
                @OwnerId, @CreatedAt, @CreatedBy, @UpdatedAt, @UpdatedBy, 1)
            RETURNING id;
            """;

        await conn.ExecuteAsync(new CommandDefinition(insertSql, new
        {
            Id                  = activity.Id,
            TenantId            = activity.TenantId,
            IdempotencyKey      = idempotencyKey,
            PayloadHash         = payloadHash,
            Type                = activity.Type.ToString(),
            Status              = activity.Status.ToString(),
            Subject             = activity.Subject,
            Notes               = activity.Notes,
            ScheduledAt         = activity.ScheduledAt,
            DurationMinutes     = activity.DurationMinutes,
            LinkedCustomerId    = activity.LinkedCustomerId,
            LinkedContactId     = activity.LinkedContactId,
            LinkedOpportunityId = activity.LinkedOpportunityId,
            OwnerId             = activity.OwnerId,
            CreatedAt           = activity.CreatedAt,
            CreatedBy           = activity.CreatedBy,
            UpdatedAt           = activity.UpdatedAt,
            UpdatedBy           = activity.UpdatedBy,
        }, transaction: tx, cancellationToken: ct));

        await AppendAuditEventAsync(conn, tx, activity.DomainEvents[0], actorId, requestId, ct);
        await tx.CommitAsync(ct);

        return await FetchByIdAsync(conn, tenantId, activity.Id, null, ct);
    }

    // ── Complete ──────────────────────────────────────────────────────────────

    public async Task<ActivityDto> CompleteActivityAsync(
        Guid tenantId,
        Guid actorId,
        string requestId,
        Guid activityId,
        CompleteActivityCommand command,
        CancellationToken ct)
    {
        await using var conn = await connectionFactory.OpenForTenantAsync(tenantId, ct);
        await using var tx   = await conn.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);

        var activity = await LoadAsync(conn, tx, tenantId, activityId, ct);
        activity.AssertBelongsToTenant(tenantId);

        if (command.ExpectedVersion.HasValue && activity.Version != command.ExpectedVersion.Value)
        {
            throw new ConcurrencyException("Activity", command.ExpectedVersion.Value, activity.Version);
        }

        var now = DateTimeOffset.UtcNow;
        activity.Complete(command.Outcome, command.ActualDurationMinutes, command.ClosingNotes, actorId, now);

        const string updateSql =
            """
            UPDATE activities
            SET status = @Status, outcome = @Outcome, completed_at = @CompletedAt,
                duration_minutes = @DurationMinutes, description = @Notes, notes = @Notes,
                updated_at = @UpdatedAt, updated_by = @UpdatedBy,
                version = version + 1
            WHERE id = @Id AND tenant_id = @TenantId AND version = @Version;
            """;

        var rows = await conn.ExecuteAsync(new CommandDefinition(updateSql, new
        {
            Id              = activity.Id,
            TenantId        = tenantId,
            Version         = activity.Version,
            Status          = activity.Status.ToString(),
            Outcome         = activity.Outcome,
            CompletedAt     = activity.CompletedAt,
            DurationMinutes = activity.DurationMinutes,
            Notes           = activity.Notes,
            UpdatedAt       = now,
            UpdatedBy       = actorId,
        }, transaction: tx, cancellationToken: ct));

        if (rows == 0)
        {
            throw new ConcurrencyException("Activity", activity.Version, null);
        }

        await AppendAuditEventAsync(conn, tx, activity.DomainEvents[0], actorId, requestId, ct);
        await tx.CommitAsync(ct);

        return await FetchByIdAsync(conn, tenantId, activityId, null, ct);
    }

    // ── Cancel ────────────────────────────────────────────────────────────────

    public async Task<ActivityDto> CancelActivityAsync(
        Guid tenantId,
        Guid actorId,
        string requestId,
        Guid activityId,
        CancelActivityCommand command,
        CancellationToken ct)
    {
        await using var conn = await connectionFactory.OpenForTenantAsync(tenantId, ct);
        await using var tx   = await conn.BeginTransactionAsync(IsolationLevel.RepeatableRead, ct);

        var activity = await LoadAsync(conn, tx, tenantId, activityId, ct);
        activity.AssertBelongsToTenant(tenantId);

        if (command.ExpectedVersion.HasValue && activity.Version != command.ExpectedVersion.Value)
        {
            throw new ConcurrencyException("Activity", command.ExpectedVersion.Value, activity.Version);
        }

        var now = DateTimeOffset.UtcNow;
        activity.Cancel(command.Reason, actorId, now);

        const string updateSql =
            """
            UPDATE activities
            SET status = @Status, description = @Notes, notes = @Notes,
                updated_at = @UpdatedAt, updated_by = @UpdatedBy,
                version = version + 1
            WHERE id = @Id AND tenant_id = @TenantId AND version = @Version;
            """;

        var rows = await conn.ExecuteAsync(new CommandDefinition(updateSql, new
        {
            Id       = activity.Id,
            TenantId = tenantId,
            Version  = activity.Version,
            Status   = activity.Status.ToString(),
            Notes    = activity.Notes,
            UpdatedAt = now,
            UpdatedBy = actorId,
        }, transaction: tx, cancellationToken: ct));

        if (rows == 0)
        {
            throw new ConcurrencyException("Activity", activity.Version, null);
        }

        await AppendAuditEventAsync(conn, tx, activity.DomainEvents[0], actorId, requestId, ct);
        await tx.CommitAsync(ct);

        return await FetchByIdAsync(conn, tenantId, activityId, null, ct);
    }

    // ── Unified customer timeline ─────────────────────────────────────────────

    public async Task<CustomerTimelineDto> GetCustomerTimelineAsync(
        Guid tenantId,
        Guid customerId,
        int limit,
        DateTimeOffset? before,
        Guid? beforeEntryId,
        CancellationToken ct)
    {
        await using var conn = await connectionFactory.OpenForTenantAsync(tenantId, ct);

        const string sql =
            """
            SELECT
                entry_id         AS EntryId,
                entry_kind       AS EntryKind,
                event_type       AS EventType,
                summary          AS Summary,
                detail           AS Detail,
                linked_opportunity_id AS LinkedOpportunityId,
                linked_activity_id    AS LinkedActivityId,
                actor_id         AS ActorId,
                occurred_at      AS OccurredAt,
                activity_status AS ActivityStatus
            FROM customer_timeline_view
            WHERE tenant_id   = @TenantId
              AND customer_id = @CustomerId
              AND (
                    @Before::timestamptz IS NULL
                    OR (@BeforeEntryId::uuid IS NULL AND occurred_at < @Before)
                    OR (occurred_at, entry_id) < (@Before, @BeforeEntryId)
                  )
            ORDER BY occurred_at DESC, entry_id DESC
            LIMIT @Limit;
            """;

        var rows = await conn.QueryRecordsAsync<TimelineEntryDto>(
            new CommandDefinition(sql,
                new { TenantId = tenantId, CustomerId = customerId, Before = before, BeforeEntryId = beforeEntryId, Limit = limit + 1 },
                cancellationToken: ct));

        var hasMore = rows.Count > limit;
        var entries = (hasMore ? rows.Take(limit) : rows).ToList();

        return new CustomerTimelineDto(
            CustomerId:    customerId,
            Entries:       entries,
            HasMore:       hasMore,
            OldestEntryAt: entries.Count > 0 ? entries[^1].OccurredAt : null,
            OldestEntryId: entries.Count > 0 ? entries[^1].EntryId : null);
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    private static async Task<Activity> LoadAsync(
        System.Data.Common.DbConnection conn,
        System.Data.Common.DbTransaction tx,
        Guid tenantId,
        Guid activityId,
        CancellationToken ct)
    {
        const string sql =
            """
            SELECT id AS Id, tenant_id AS TenantId, activity_type AS ActivityType,
                   status AS Status, subject AS Subject, notes AS Notes,
                   scheduled_at AS ScheduledAt, completed_at AS CompletedAt,
                   duration_minutes AS DurationMinutes, outcome AS Outcome,
                   linked_customer_id AS LinkedCustomerId,
                   linked_contact_id AS LinkedContactId,
                   owner_id AS OwnerId, created_at AS CreatedAt,
                   created_by AS CreatedBy, updated_at AS UpdatedAt,
                   updated_by AS UpdatedBy, version AS Version
            FROM activities
            WHERE id = @Id AND tenant_id = @TenantId
            FOR UPDATE;
            """;

        var row = await conn.QueryRecordSingleOrDefaultAsync<ActivityPersistenceRow>(
            new CommandDefinition(sql, new { Id = activityId, TenantId = tenantId },
                transaction: tx, cancellationToken: ct));

        if (row is null)
        {
            throw DomainException.NotFound("Activity", activityId);
        }

        return Activity.Reconstitute(
            id:                  row.Id,
            tenantId:            row.TenantId,
            type:                Enum.Parse<ActivityType>(row.ActivityType),
            status:              Enum.Parse<ActivityStatus>(row.Status),
            subject:             row.Subject,
            notes:               row.Notes,
            scheduledAt:         row.ScheduledAt,
            completedAt:         row.CompletedAt,
            durationMinutes:     row.DurationMinutes,
            outcome:             row.Outcome,
            linkedCustomerId:    row.LinkedCustomerId,
            linkedContactId:     row.LinkedContactId,
            linkedOpportunityId: row.LinkedOpportunityId,
            ownerId:             row.OwnerId,
            createdAt:           row.CreatedAt,
            createdBy:           row.CreatedBy,
            updatedAt:           row.UpdatedAt,
            updatedBy:           row.UpdatedBy,
            version:             row.Version);
    }

    private static async Task<ActivityDto> FetchByIdAsync(
        System.Data.Common.DbConnection conn,
        Guid tenantId,
        Guid activityId,
        System.Data.Common.DbTransaction? tx,
        CancellationToken ct)
    {
        const string sql =
            """
            SELECT id AS Id, tenant_id AS TenantId, activity_type AS Type,
                   status AS Status, subject AS Subject, notes AS Notes,
                   scheduled_at AS ScheduledAt, completed_at AS CompletedAt,
                   duration_minutes AS DurationMinutes, outcome AS Outcome,
                   linked_customer_id AS LinkedCustomerId,
                   linked_contact_id AS LinkedContactId,
                   linked_opportunity_id AS LinkedOpportunityId,
                   owner_id AS OwnerId,
                   created_at AS CreatedAt, updated_at AS UpdatedAt,
                   version AS Version
            FROM activities
            WHERE id = @Id AND tenant_id = @TenantId;
            """;

        return await conn.QueryRecordSingleAsync<ActivityDto>(
            new CommandDefinition(sql, new { Id = activityId, TenantId = tenantId },
                transaction: tx, cancellationToken: ct));
    }

    private static async Task AppendAuditEventAsync(
        System.Data.Common.DbConnection conn,
        System.Data.Common.DbTransaction tx,
        CURE.Domain.Shared.DomainEvent domainEvent,
        Guid actorId,
        string requestId,
        CancellationToken ct)
    {
        const string sql =
            """
            INSERT INTO audit_events (
                id, tenant_id, actor_id, action, entity_type, entity_id, request_id,
                before_state, after_state, aggregate_type, aggregate_id, event_type,
                customer_id, occurred_at, payload)
            VALUES (
                @Id, @TenantId, @ActorId, @Action, @AggregateType, @AggregateId, @RequestId,
                NULL, @Payload::jsonb, @AggregateType, @AggregateId, @EventType,
                @CustomerId, @OccurredAt, @Payload::jsonb);
            """;

        var payload = JsonSerializer.Serialize(domainEvent);
        await conn.ExecuteAsync(new CommandDefinition(sql, new
        {
            Id            = domainEvent.EventId,
            TenantId      = domainEvent.TenantId,
            Action        = domainEvent.QualifiedName,
            RequestId     = requestId,
            AggregateType = domainEvent.AggregateType,
            AggregateId   = domainEvent.AggregateId,
            EventType     = domainEvent.QualifiedName,
            CustomerId    = domainEvent.CustomerId,
            ActorId       = actorId,
            OccurredAt    = domainEvent.OccurredAt,
            Payload       = payload,
        }, transaction: tx, cancellationToken: ct));
    }

    private sealed record ActivityPersistenceRow(
        Guid Id,
        Guid TenantId,
        string ActivityType,
        string Status,
        string Subject,
        string? Notes,
        DateTimeOffset? ScheduledAt,
        DateTimeOffset? CompletedAt,
        int? DurationMinutes,
        string? Outcome,
        Guid? LinkedCustomerId,
        Guid? LinkedContactId,
        Guid? LinkedOpportunityId,
        Guid OwnerId,
        DateTimeOffset CreatedAt,
        Guid CreatedBy,
        DateTimeOffset UpdatedAt,
        Guid UpdatedBy,
        int Version);
}
