using Microsoft.Extensions.Options;
using Npgsql;

namespace CURE.Infrastructure.Persistence;

public sealed class PostgresConnectionFactory(IOptions<DatabaseOptions> options)
{
    private readonly DatabaseOptions settings = options.Value;

    public async Task<NpgsqlConnection> OpenAsync(CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(settings.ConnectionString))
        {
            throw new InvalidOperationException("Database:ConnectionString must identify the non-owner application role.");
        }

        var connection = new NpgsqlConnection(settings.ConnectionString);
        await connection.OpenAsync(cancellationToken);
        return connection;
    }

    public async Task<NpgsqlConnection> OpenForTenantAsync(Guid tenantId, CancellationToken cancellationToken)
    {
        var connection = await OpenAsync(cancellationToken);
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT set_config('app.tenant_id', $1, false);";
        command.Parameters.AddWithValue(tenantId.ToString());
        await command.ExecuteNonQueryAsync(cancellationToken);
        return connection;
    }
}
