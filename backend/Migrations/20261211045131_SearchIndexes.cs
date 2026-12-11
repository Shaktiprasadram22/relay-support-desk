using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Relay.Api.Migrations
{
    /// <inheritdoc />
    public partial class SearchIndexes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("CREATE EXTENSION IF NOT EXISTS pg_trgm;");
            foreach (var column in new[] { "Title", "RequesterName", "RequesterEmail", "Id" })
                migrationBuilder.Sql($"CREATE INDEX \"IX_Tickets_{column}_trgm\" ON \"Tickets\" USING gin (\"{column}\" gin_trgm_ops);");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            foreach (var column in new[] { "Title", "RequesterName", "RequesterEmail", "Id" })
                migrationBuilder.Sql($"DROP INDEX IF EXISTS \"IX_Tickets_{column}_trgm\";");
        }
    }
}
