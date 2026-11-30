namespace CURE.Domain.Tests.Engagement;

using CURE.Application.Engagement;
using System.Text.Json;
using Xunit;

public sealed class ActivityContractTests
{
    private static readonly JsonSerializerOptions WebJsonOptions = new(JsonSerializerDefaults.Web);

    [Fact]
    public void LogActivityContractAcceptsFrontendActivityTypeName()
    {
        var command = JsonSerializer.Deserialize<LogActivityCommand>(
            """{"type":"Call","subject":"Customer follow-up"}""",
            WebJsonOptions);

        Assert.NotNull(command);
        Assert.Equal(ActivityTypeDto.Call, command.Type);
    }
}
