using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace Relay;

public record TicketQuery(string Q, string Status, string Priority, string Assignee, int Page, int PageSize, string? Cursor)
{
    public static TicketQuery Parse(HttpRequest request)
    {
        var q = request.Query;
        int Integer(string key, int fallback, int max)
        {
            if (!q.ContainsKey(key)) return fallback;
            if (!int.TryParse(q[key], out var value) || value < 1 || value > max) throw new ApiException(400, $"{key} must be between 1 and {max}.");
            return value;
        }
        var query = new TicketQuery(q["q"].ToString().Trim(), q["status"].ToString(), q["priority"].ToString(), q["assignee"].ToString(), Integer("page", 1, 100), Integer("pageSize", 12, 50), q["cursor"].FirstOrDefault());
        if (query.Q.Length > 100 || (query.Status != "" && !Rules.Statuses.Contains(query.Status)) || (query.Priority != "" && !Rules.Priorities.Contains(query.Priority)) || (query.Assignee != "" && query.Assignee != "unassigned" && !Rules.Agents.ContainsKey(query.Assignee)))
            throw new ApiException(400, "The search or filter values are invalid.");
        return query;
    }
}
public static class Pagination
{
    private record CursorData(DateTime CreatedAt, string Id, string Scope);
    public static IQueryable<Ticket> Filter(IQueryable<Ticket> rows, TicketQuery query)
    {
        if (query.Q.Length > 0)
        {
            var pattern = "%" + query.Q.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
            rows = rows.Where(t => EF.Functions.ILike(t.Title, pattern) || EF.Functions.ILike(t.RequesterName, pattern) || EF.Functions.ILike(t.RequesterEmail, pattern) || EF.Functions.ILike(t.Id, pattern));
        }
        if (query.Status != "") rows = rows.Where(t => t.Status == query.Status);
        if (query.Priority != "") rows = rows.Where(t => t.Priority == query.Priority);
        if (query.Assignee == "unassigned") rows = rows.Where(t => t.AssigneeId == null);
        else if (query.Assignee != "") rows = rows.Where(t => t.AssigneeId == query.Assignee);
        return rows;
    }
    public static async Task<Paged<Ticket>> Read(AppDbContext db, TicketQuery query, CancellationToken ct)
    {
        var rows = Filter(db.Tickets.AsNoTracking(), query);
        var total = await rows.CountAsync(ct);
        var scope = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{db.TenantId}|{query.Q}|{query.Status}|{query.Priority}|{query.Assignee}")));
        if (!string.IsNullOrEmpty(query.Cursor))
        {
            CursorData cursor;
            try
            {
                if (query.Cursor.Length > 1000) throw new FormatException();
                cursor = JsonSerializer.Deserialize<CursorData>(Convert.FromBase64String(query.Cursor)) ?? throw new FormatException();
                if (cursor.Scope != scope || cursor.Id.Length > 40 || cursor.CreatedAt.Kind != DateTimeKind.Utc) throw new FormatException();
            }
            catch (Exception e) when (e is FormatException or JsonException or ArgumentException or NullReferenceException) { throw new ApiException(400, "This cursor is invalid or belongs to different filters or a different workspace."); }
            rows = rows.Where(t => t.CreatedAt < cursor.CreatedAt || (t.CreatedAt == cursor.CreatedAt && string.Compare(t.Id, cursor.Id) < 0));
        }
        rows = rows.OrderByDescending(t => t.CreatedAt).ThenByDescending(t => t.Id);
        if (string.IsNullOrEmpty(query.Cursor)) rows = rows.Skip((query.Page - 1) * query.PageSize);
        // Projection keeps large descriptions out of a queue response; no related-entity N+1 queries.
        var items = await rows.Take(query.PageSize + 1).Select(t => new Ticket
        {
            TenantId = t.TenantId,
            Id = t.Id,
            Title = t.Title,
            RequesterName = t.RequesterName,
            RequesterEmail = t.RequesterEmail,
            Category = t.Category,
            Status = t.Status,
            Priority = t.Priority,
            AssigneeId = t.AssigneeId,
            CreatedAt = t.CreatedAt,
            UpdatedAt = t.UpdatedAt,
            DueAt = t.DueAt,
            Version = t.Version
        }).ToListAsync(ct);
        var hasMore = items.Count > query.PageSize;
        if (hasMore) items.RemoveAt(items.Count - 1);
        var last = items.LastOrDefault();
        var next = hasMore && last is not null ? Convert.ToBase64String(JsonSerializer.SerializeToUtf8Bytes(new CursorData(last.CreatedAt, last.Id, scope))) : null;
        return new(items, total, query.Page, query.PageSize, next);
    }
}
