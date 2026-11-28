namespace Alafe.Api.Services;

public abstract class ApiApplicationException(string message, string code,
    object? meta = null) : Exception(message)
{
    public string Code { get; } = code;
    public object? Meta { get; } = meta;
}

public sealed class ConflictException : ApiApplicationException
{
    public ConflictException(string message, IReadOnlyDictionary<string, object?>? meta = null) : base(message, "CONFLICT", meta) { }
    public ConflictException(string message, string code, object? meta = null) : base(message, code, meta) { }
}

public sealed class ForbiddenException(string message, IReadOnlyDictionary<string, object?>? meta = null)
    : ApiApplicationException(message, "FORBIDDEN", meta);

public sealed class UnprocessableEntityException : ApiApplicationException
{
    public UnprocessableEntityException(string message, IReadOnlyDictionary<string, object?>? meta = null) : base(message, "UNPROCESSABLE_ENTITY", meta) { }
    public UnprocessableEntityException(string message, string code, object? meta = null) : base(message, code, meta) { }
}

public sealed class ServiceUnavailableException(string message, string code = "SERVICE_UNAVAILABLE", object? meta = null)
    : ApiApplicationException(message, code, meta);
