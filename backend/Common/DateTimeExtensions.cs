namespace Alafe.Api.Common;

public static class DateTimeExtensions
{
    public static DateTime TruncateToSeconds(this DateTime value) =>
        value.AddTicks(-(value.Ticks % TimeSpan.TicksPerSecond));
}
