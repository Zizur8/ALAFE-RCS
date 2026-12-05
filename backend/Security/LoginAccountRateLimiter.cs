using System.Threading.RateLimiting;

namespace Alafe.Api.Security;

public sealed class LoginAccountRateLimiter : IDisposable
{
    internal static readonly TimeSpan Window = TimeSpan.FromMinutes(2);

    private readonly PartitionedRateLimiter<string> limiter = PartitionedRateLimiter.Create<string, string>(correo =>
        RateLimitPartition.GetSlidingWindowLimiter(correo.Trim().ToLowerInvariant(), _ => new SlidingWindowRateLimiterOptions
        {
            PermitLimit = 24,
            Window = Window,
            SegmentsPerWindow = 4,
            QueueLimit = 0
        }));

    public RateLimitLease AttemptAcquire(string correo) => limiter.AttemptAcquire(correo);

    public void Dispose() => limiter.Dispose();
}
