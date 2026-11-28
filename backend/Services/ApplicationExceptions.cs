namespace Alafe.Api.Services;

public abstract class ApiApplicationException(string message, string code,
    IReadOnlyDictionary<string, object?>? meta = null) : Exception(message)
{
    public string Code { get; } = code;
    public IReadOnlyDictionary<string, object?>? Meta { get; } = meta;
}

public sealed class ConflictException(string message, IReadOnlyDictionary<string, object?>? meta = null)
    : ApiApplicationException(message, "CONFLICT", meta);

public sealed class ForbiddenException(string message, IReadOnlyDictionary<string, object?>? meta = null)
    : ApiApplicationException(message, "FORBIDDEN", meta);

public sealed class UnprocessableEntityException(string message, IReadOnlyDictionary<string, object?>? meta = null)
    : ApiApplicationException(message, "UNPROCESSABLE_ENTITY", meta);
