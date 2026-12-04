using System.Collections.Generic;
using System.Data;
using System.Globalization;
using System.Reflection;
using Dapper;

namespace CURE.Infrastructure.Persistence;

internal static class DapperRecordMapping
{
    public static async Task<List<T>> QueryRecordsAsync<T>(
        this IDbConnection connection,
        CommandDefinition command)
        where T : class
    {
        var rows = await connection.QueryAsync<dynamic>(command);
        return rows.Select(row => Materialize<T>((object)row)).ToList();
    }

    public static async Task<T> QueryRecordSingleAsync<T>(
        this IDbConnection connection,
        CommandDefinition command)
        where T : class
    {
        var row = await connection.QuerySingleAsync<dynamic>(command);
        return Materialize<T>((object)row);
    }

    public static async Task<T?> QueryRecordSingleOrDefaultAsync<T>(
        this IDbConnection connection,
        CommandDefinition command)
        where T : class
    {
        var row = await connection.QuerySingleOrDefaultAsync<dynamic>(command);
        return row is null ? null : Materialize<T>((object)row);
    }

    public static async Task<List<T>> ReadRecordsAsync<T>(this SqlMapper.GridReader grid)
        where T : class
    {
        var rows = await grid.ReadAsync<dynamic>();
        return rows.Select(row => Materialize<T>((object)row)).ToList();
    }

    private static T Materialize<T>(object row)
        where T : class
    {
        if (row is not IDictionary<string, object?> values)
        {
            throw new InvalidOperationException(
                $"Dapper returned an unsupported row type for {typeof(T).Name}.");
        }

        var columns = new Dictionary<string, object?>(values, StringComparer.OrdinalIgnoreCase);
        var constructor = typeof(T)
            .GetConstructors(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic)
            .Where(candidate => candidate.GetParameters().All(
                parameter => parameter.Name is not null && columns.ContainsKey(parameter.Name)))
            .OrderByDescending(candidate => candidate.GetParameters().Length)
            .ThenBy(candidate => candidate.IsPublic ? 0 : 1)
            .FirstOrDefault()
            ?? throw new InvalidOperationException(
                $"No constructor for {typeof(T).Name} matches the selected database columns.");

        var arguments = constructor.GetParameters()
            .Select(parameter => ConvertValue(columns[parameter.Name!], parameter.ParameterType))
            .ToArray();

        try
        {
            return (T)constructor.Invoke(arguments);
        }
        catch (TargetInvocationException exception) when (exception.InnerException is not null)
        {
            throw new InvalidOperationException(
                $"Could not materialize database row as {typeof(T).Name}.",
                exception.InnerException);
        }
    }

    private static object? ConvertValue(object? value, Type destinationType)
    {
        if (value is null or DBNull)
        {
            if (!destinationType.IsValueType || Nullable.GetUnderlyingType(destinationType) is not null)
            {
                return null;
            }

            throw new InvalidOperationException(
                $"Database returned NULL for required value {destinationType.Name}.");
        }

        var targetType = Nullable.GetUnderlyingType(destinationType) ?? destinationType;
        if (targetType.IsInstanceOfType(value))
        {
            return value;
        }

        if (targetType == typeof(DateTimeOffset) && value is DateTime dateTime)
        {
            return new DateTimeOffset(DateTime.SpecifyKind(dateTime, DateTimeKind.Utc));
        }

        if (targetType == typeof(DateTime) && value is DateTimeOffset dateTimeOffset)
        {
            return dateTimeOffset.UtcDateTime;
        }

        if (targetType == typeof(DateOnly) && value is DateTime date)
        {
            return DateOnly.FromDateTime(date);
        }

        if (targetType.IsEnum)
        {
            return value is string text
                ? Enum.Parse(targetType, text, ignoreCase: true)
                : Enum.ToObject(targetType, value);
        }

        return Convert.ChangeType(value, targetType, CultureInfo.InvariantCulture);
    }
}
