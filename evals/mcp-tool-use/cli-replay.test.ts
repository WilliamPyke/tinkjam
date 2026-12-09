import { describe, expect, it } from "vite-plus/test";

import { claudeContent, claudeReplay, codexOutput, coerceInput } from "./cli-replay.ts";

describe("claudeReplay", () => {
  it("shows a deferred tool only once a ToolSearch result referenced it", () => {
    const tools = [
      { name: "Bash", input_schema: {} },
      { name: "mcp__t3-code__delegate_task", defer_loading: true, input_schema: {} },
      { name: "mcp__t3-code__html_render", defer_loading: true, input_schema: {} },
    ];
    const loaded = {
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "toolu_1",
          content: [{ type: "tool_reference", tool_name: "mcp__t3-code__delegate_task" }],
        },
      ],
    };
    const { prompt } = claudeReplay({ system: "", tools, messages: [loaded] });
    expect(prompt).toContain('"name":"mcp__t3-code__delegate_task"');
    expect(prompt).toContain("Tool loaded: mcp__t3-code__delegate_task");
    expect(prompt).not.toContain('"name":"mcp__t3-code__html_render"');
  });
});

describe("claudeContent", () => {
  it("takes the first message's own tool calls, and the structured reply only when it has none", () => {
    const native = claudeContent(
      [
        { type: "thinking", thinking: "..." },
        { type: "text", text: "Reading the board." },
        { type: "tool_use", id: "a", name: "mcp__t3-code__t3_board_read", input: {} },
      ],
      undefined,
      "0",
    );
    expect(native.stop_reason).toBe("tool_use");
    expect(native.content.map((block) => block.type)).toEqual(["text", "tool_use"]);

    const written = claudeContent(
      [{ type: "tool_use", id: "s", name: "StructuredOutput", input: {} }],
      { text: "", tool_calls: [{ name: "Bash", input: '{"command":"ls"}' }] },
      "1",
    );
    expect(written.content).toEqual([
      { type: "tool_use", id: "toolu_cli_1_0", name: "Bash", input: { command: "ls" } },
    ]);

    const ended = claudeContent([], { text: "Done.", tool_calls: [] }, "2");
    expect(ended).toEqual({ content: [{ type: "text", text: "Done." }], stop_reason: "end_turn" });
  });
});

describe("coerceInput", () => {
  it("parses a JSON string where the schema wants another type, and keeps real strings", () => {
    const schema = {
      properties: {
        changes: { type: "array" },
        max_results: { type: "number" },
        query: { type: "string" },
        note: { type: ["object", "null"] },
      },
    };
    expect(
      coerceInput(schema, {
        changes: '[{"id":"n1"}]',
        max_results: "5",
        query: "[1]",
        note: "not json",
        extra: "1",
      }),
    ).toEqual({
      changes: [{ id: "n1" }],
      max_results: 5,
      query: "[1]",
      note: "not json",
      extra: "1",
    });
  });
});

describe("codexOutput", () => {
  it("makes free-form tools custom tool calls and the rest function calls", () => {
    const output = codexOutput(
      {
        text: "",
        tool_calls: [
          { name: "exec", input: "text(1);" },
          { name: "wait", input: "{}" },
        ],
      },
      "3",
      ["exec"],
    );
    expect(output.map((item) => item.type)).toEqual(["custom_tool_call", "function_call"]);
  });
});
