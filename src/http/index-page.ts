/** The page served at `/`, for a person who opens the server's address in a browser. */
export const INDEX_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Distancematrix.ai MCP server</title></head>
<body>
<h1>Distancematrix.ai MCP server</h1>
<p>Model Context Protocol endpoint for AI agents: <code>/mcp</code> (Streamable HTTP).</p>
<p>Tools: distance_matrix, travel_time, geocode, reverse_geocode.</p>
<p>Authenticate with your Distancematrix.ai key: <code>Authorization: Bearer &lt;key&gt;</code> or <code>X-API-Key: &lt;key&gt;</code>.</p>
<p>Setup guide: <a href="https://github.com/distancematrix-ai/distance-matrix-mcp-server">github.com/distancematrix-ai/distance-matrix-mcp-server</a></p>
</body></html>
`;
