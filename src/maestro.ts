// Persistent Maestro session over `maestro mcp` stdio (D15).
// Keeps one JVM + one XCTest driver alive across all flow segments (~120 ms per hierarchy dump vs ~13 s via CLI).
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

export type MaestroSession = {
  run(yaml: string): Promise<void>;
  hierarchy(): Promise<string>;
  close(): Promise<void>;
};

export type OpenMaestro = (udid: string, opts?: { cwd?: string }) => Promise<MaestroSession>;

function toolText(content: unknown): string {
  if (!Array.isArray(content)) return "";
  return content
    .filter((c): c is { type: "text"; text: string } => typeof c === "object" && c !== null && c.type === "text" && typeof c.text === "string")
    .map((c) => c.text)
    .join("\n")
    .trim();
}

export const openMaestroSession: OpenMaestro = async (udid, opts = {}) => {
  const transport = new StdioClientTransport({
    command: "maestro",
    args: ["mcp"],
    ...(opts.cwd && { cwd: opts.cwd }),
    stderr: "pipe",
  });
  let stderr = "";
  transport.stderr?.on("data", (chunk: Buffer | string) => {
    stderr = (stderr + chunk.toString()).slice(-4096);
  });

  const client = new Client({ name: "lookci", version: "0.0.1" });
  try {
    await client.connect(transport);
  } catch (e) {
    await transport.close().catch(() => {});
    const javaHint = /Unable to locate a Java Runtime/i.test(stderr)
      ? " Hint: Maestro requires Java 17+; set JAVA_HOME (for Homebrew: export JAVA_HOME=$(brew --prefix openjdk@17)/libexec/openjdk.jdk/Contents/Home)."
      : "";
    const detail = stderr.trim() || (e instanceof Error ? e.message : String(e));
    throw new Error(`Failed to start \`maestro mcp\`: ${detail}${javaHint}`);
  }

  return {
    async run(yaml) {
      const res = await client.callTool({ name: "run", arguments: { device_id: udid, yaml } }, undefined, { timeout: 300_000 });
      if (res.isError) throw new Error(`maestro run failed: ${toolText(res.content) || "unknown error"}`);
    },
    async hierarchy() {
      const res = await client.callTool({ name: "inspect_screen", arguments: { device_id: udid } }, undefined, { timeout: 60_000 });
      const text = toolText(res.content);
      if (res.isError || !text) throw new Error(`maestro inspect_screen failed: ${text || "empty response"}`);
      return text;
    },
    async close() {
      await client.close().catch(() => {});
      await transport.close().catch(() => {});
    },
  };
};
