using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Relay;

public class AppDbContext(DbContextOptions<AppDbContext> options, string tenantId) : DbContext(options)
{
    public string TenantId { get; } = tenantId;
    public DbSet<Ticket> Tickets => Set<Ticket>();
    public DbSet<Reply> Replies => Set<Reply>();
    public DbSet<Audit> Audits => Set<Audit>();
    public DbSet<TenantState> Tenants => Set<TenantState>();
    public DbSet<IdempotencyRecord> Idempotency => Set<IdempotencyRecord>();
    public DbSet<OutboxMessage> Outbox => Set<OutboxMessage>();
    public DbSet<Notification> Notifications => Set<Notification>();
    protected override void OnModelCreating(ModelBuilder b)
    {
        b.Entity<Ticket>(e =>
        {
            e.HasKey(t => new { t.TenantId, t.Id }); e.HasQueryFilter(t => t.TenantId == TenantId);
            e.Property(t => t.TenantId).HasMaxLength(40); e.Property(t => t.Id).HasMaxLength(40);
            e.Property(t => t.Title).HasMaxLength(180); e.Property(t => t.Description).HasMaxLength(10000);
            e.Property(t => t.RequesterName).HasMaxLength(80); e.Property(t => t.RequesterEmail).HasMaxLength(200);
            e.Property(t => t.Version).IsConcurrencyToken();
            e.HasIndex(t => new { t.TenantId, t.CreatedAt, t.Id }).IsDescending(false, true, true);
            e.HasIndex(t => new { t.TenantId, t.Status, t.CreatedAt, t.Id }).IsDescending(false, false, true, true);
            e.HasIndex(t => new { t.TenantId, t.AssigneeId, t.CreatedAt, t.Id }).IsDescending(false, false, true, true);
        });
        b.Entity<Reply>(e => { e.HasKey(r => new { r.TenantId, r.Id }); e.HasQueryFilter(r => r.TenantId == TenantId); e.HasIndex(r => new { r.TenantId, r.TicketId, r.CreatedAt }); e.HasOne<Ticket>().WithMany().HasForeignKey(r => new { r.TenantId, Id = r.TicketId }); e.Property(r => r.Body).HasMaxLength(8000); });
        b.Entity<Audit>(e => { e.HasKey(a => new { a.TenantId, a.Id }); e.HasQueryFilter(a => a.TenantId == TenantId); e.HasIndex(a => new { a.TenantId, a.CreatedAt }); e.HasOne<Ticket>().WithMany().HasForeignKey(a => new { a.TenantId, Id = a.TicketId }); });
        b.Entity<TenantState>(e => { e.HasKey(t => t.TenantId); e.HasQueryFilter(t => t.TenantId == TenantId); });
        b.Entity<IdempotencyRecord>(e => { e.HasKey(r => new { r.TenantId, r.Key }); e.HasQueryFilter(r => r.TenantId == TenantId); e.Property(r => r.Key).HasMaxLength(100); });
        b.Entity<OutboxMessage>(e => { e.HasKey(m => new { m.TenantId, m.Id }); e.HasQueryFilter(m => m.TenantId == TenantId); e.HasIndex(m => new { m.TenantId, m.Status, m.AvailableAt }); });
        b.Entity<Notification>(e => { e.HasKey(n => new { n.TenantId, n.Id }); e.HasQueryFilter(n => n.TenantId == TenantId); });
    }
    public Task<int> BumpRevision(CancellationToken ct) => Tenants.ExecuteUpdateAsync(s => s.SetProperty(t => t.Revision, t => t.Revision + 1), ct);
    public void Record(Ticket ticket, string actor, string action)
    {
        Audits.Add(new Audit { TenantId = TenantId, TicketId = ticket.Id, Actor = actor, Action = action });
        Outbox.Add(new OutboxMessage { TenantId = TenantId, Type = "notification", Payload = $"{ticket.Id}: {actor} {action}" });
    }
}
public class DesignTimeDbFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args) => new(new DbContextOptionsBuilder<AppDbContext>().UseNpgsql("Host=localhost;Database=relay_alpha;Username=relay;Password=local-only").Options, "northstar");
}
