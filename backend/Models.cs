using System.ComponentModel.DataAnnotations;

namespace Relay;

public class Ticket
{
    public string TenantId { get; set; } = "";
    public string Id { get; set; } = "";
    public string Title { get; set; } = "";
    public string Description { get; set; } = "";
    public string RequesterName { get; set; } = "";
    public string RequesterEmail { get; set; } = "";
    public string Category { get; set; } = "Product";
    public string Status { get; set; } = "open";
    public string Priority { get; set; } = "normal";
    public string? AssigneeId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public DateTime DueAt { get; set; }
    public int Version { get; set; } = 1;
}
public class Reply
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public string TenantId { get; set; } = "";
    public string TicketId { get; set; } = "";
    public string Author { get; set; } = "";
    public string Body { get; set; } = "";
    public bool Internal { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
public class Audit
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public string TenantId { get; set; } = "";
    public string TicketId { get; set; } = "";
    public string Actor { get; set; } = "";
    public string Action { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
public class TenantState
{
    public string TenantId { get; set; } = "";
    public long Revision { get; set; }
}
public class IdempotencyRecord
{
    public string TenantId { get; set; } = "";
    public string Key { get; set; } = "";
    public string RequestHash { get; set; } = "";
    public string ResponseJson { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
public class OutboxMessage
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N");
    public string TenantId { get; set; } = "";
    public string Type { get; set; } = "notification";
    public string Payload { get; set; } = "";
    public string Status { get; set; } = "pending";
    public int Attempts { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime AvailableAt { get; set; } = DateTime.UtcNow;
    public DateTime? LockedUntil { get; set; }
    public string? LeaseToken { get; set; }
    public string? LastError { get; set; }
    public string? Result { get; set; }
}
public class Notification
{
    public string Id { get; set; } = ""; // outbox event ID: unique, idempotent delivery
    public string TenantId { get; set; } = "";
    public string Message { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
public record TicketInput(
    [property: Required, StringLength(180, MinimumLength = 4)] string Title,
    [property: Required, StringLength(10000, MinimumLength = 10)] string Description,
    [property: Required, StringLength(80)] string RequesterName,
    [property: Required, EmailAddress, StringLength(200)] string RequesterEmail,
    string Category, string Priority, string? AssigneeId);
public record TicketUpdate(string Status, string Priority, string? AssigneeId, int Version);
public record ReplyInput([property: Required, StringLength(8000)] string Body, bool Internal);
public record DemoLogin(string TenantId, string Role);
public record NamedCount(string Name, int Count);
public record DayCount(string Date, int Count);
public record AgentCount(string Id, int Count);
public record Summary(int Total, int Open, int InProgress, int Waiting, int Resolved, int Unassigned, int Urgent, int Overdue, NamedCount[] ByCategory, DayCount[] ByDay, AgentCount[] ByAgent);
public record Paged<T>(IReadOnlyList<T> Items, int Total, int Page, int PageSize, string? NextCursor);
public record ExportView(string Id, string Status, DateTime CreatedAt, int Attempts, string? Result);

public static class Rules
{
    public static readonly string[] Statuses = ["open", "in_progress", "waiting", "resolved"];
    public static readonly string[] Priorities = ["urgent", "high", "normal", "low"];
    public static readonly string[] Categories = ["Account", "Billing", "Integrations", "Product", "Technical"];
    public static readonly Dictionary<string, string> Agents = new() { ["maya"] = "Maya Chen", ["alex"] = "Alex Morgan", ["sam"] = "Sam Rivera" };
    public static void Validate(object input)
    {
        var failures = new List<ValidationResult>();
        if (!Validator.TryValidateObject(input, new ValidationContext(input), failures, true))
            throw new ApiException(400, string.Join(" ", failures.Select(f => f.ErrorMessage)));
    }
    public static void ValidateProperties(string priority, string? assignee, string? status = null, string? category = null)
    {
        if (!Priorities.Contains(priority) || (assignee is not null && !Agents.ContainsKey(assignee)) ||
            (status is not null && !Statuses.Contains(status)) || (category is not null && !Categories.Contains(category)))
            throw new ApiException(400, "Choose a valid priority, status, category, and workspace assignee.");
    }
}
public class ApiException(int status, string message) : Exception(message) { public int Status { get; } = status; }
