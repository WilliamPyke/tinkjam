/**
 * Replays one step of a captured request on a signed-in CLI, which takes neither tools nor
 * history: the tools and the conversation go in the prompt as text. Claude's tool calls are
 * caught unrun; Codex writes its calls as JSON. Compare CLI runs only with CLI runs.
 */
type Block = { readonly type: string; readonly [key: string]: unknown };
type Message = { readonly role: string; readonly content: string | ReadonlyArray<Block> };
type Tool = { readonly name: string; readonly [key: string]: unknown };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const valueText = (value: unknown) =>
  typeof value === "string" ? value : (JSON.stringify(value) ?? "");

/** The reply both CLIs give. Codex's strict schemas allow no free-form object, so input is text. */
export const REPLY_SCHEMA = {
  type: "object",
  properties: {
    text: { type: "string" },
    tool_calls: {
      type: "array",
      items: {
        type: "object",
        properties: { name: { type: "string" }, input: { type: "string" } },
        required: ["name", "input"],
        additionalProperties: false,
      },
    },
  },
  required: ["text", "tool_calls"],
  additionalProperties: false,
} as const;

export type ReplayReply = {
  readonly text: string;
  readonly tool_calls: ReadonlyArray<{ readonly name: string; readonly input: string }>;
};

export const decodeReply = (structured: unknown): ReplayReply => {
  if (!isRecord(structured) || !Array.isArray(structured.tool_calls)) {
    throw new Error(
      `The CLI's reply is not a replay reply: ${valueText(structured).slice(0, 300)}`,
    );
  }
  return {
    text: typeof structured.text === "string" ? structured.text : "",
    tool_calls: structured.tool_calls.flatMap((call: unknown) =>
      isRecord(call) && typeof call.name === "string"
        ? [{ name: call.name, input: valueText(call.input) }]
        : [],
    ),
  };
};

/** Codex's developer instructions for a replay, so it writes tool calls in its JSON reply. */
export const REPLAY_NOTE =
  "This session replays a conversation step by step. None of the tools the conversation names can be called directly here: a direct call fails. Write every tool call the assistant makes in the tool_calls of your JSON reply, where it is answered.";

const INTRO = [
  "This session replays a conversation step by step. Your own tools are not part of it, and nothing about this computer, its user or any instructions given before this message applies.",
  "Any environment section you were given (a working directory, platform, shell, scratchpad or account) describes the machine running the replay, not the assistant's. The assistant's machine is the one its own conversation describes: its paths, files and shell.",
  "Below are the tools the assistant has in the conversation and the conversation so far. Write the assistant's next message, exactly as you would if you were the assistant with those tools.",
];

// Claude makes undeclared tool calls natively once the CLI declares its StructuredOutput tool.
const CLAUDE_PROTOCOL = [
  ...INTRO,
  "Make the tool calls the assistant makes now as tool calls, with the tools' exact names and inputs. Each is answered before the assistant goes on.",
  'When the assistant ends its turn, reply with JSON: "text" is its final message to the user, and "tool_calls" is empty.',
].join("\n");

const PROTOCOL = (freeform: ReadonlyArray<string>) =>
  [
    ...INTRO,
    'Reply with JSON: "text" is what the assistant says in this message (empty if nothing), and "tool_calls" lists the tool calls it makes now, in order, each with the tool\'s exact "name" and its "input" as a JSON object written as a string.',
    ...(freeform.length > 0
      ? [
          `${freeform.map((name) => `"${name}"`).join(", ")} take${freeform.length === 1 ? "s" : ""} free-form text: its "input" is that text itself, not JSON.`,
        ]
      : []),
    'Each tool call is answered before the assistant goes on. An empty "tool_calls" ends the assistant\'s turn, and "text" is then its final message to the user.',
  ].join("\n");

const claudeBlock = (block: Block): string => {
  switch (block.type) {
    case "text":
      return valueText(block.text);
    case "tool_use":
      return `<tool_call name="${valueText(block.name)}" id="${valueText(block.id)}">\n${valueText(block.input)}\n</tool_call>`;
    case "tool_result": {
      // A ToolSearch result is a list of tool references: those tools are now loaded.
      const content = Array.isArray(block.content)
        ? block.content
            .map((part: unknown) =>
              isRecord(part) && part.type === "tool_reference"
                ? `Tool loaded: ${valueText(part.tool_name)}`
                : isRecord(part) && part.type === "text"
                  ? valueText(part.text)
                  : valueText(part),
            )
            .join("\n")
        : valueText(block.content);
      const error = block.is_error === true ? ' is_error="true"' : "";
      return `<tool_result id="${valueText(block.tool_use_id)}"${error}>\n${content}\n</tool_result>`;
    }
    default:
      // Thinking and other blocks are the model's own and never shown back to it as text.
      return "";
  }
};

const loadedByReference = (messages: ReadonlyArray<Message>) =>
  new Set(
    messages.flatMap((message) =>
      typeof message.content === "string"
        ? []
        : message.content.flatMap((block) =>
            block.type === "tool_result" && Array.isArray(block.content)
              ? block.content.flatMap((part: unknown) =>
                  isRecord(part) && part.type === "tool_reference"
                    ? [valueText(part.tool_name)]
                    : [],
                )
              : [],
          ),
    ),
  );

const toolText = (tool: Tool) =>
  JSON.stringify({
    name: tool.name,
    description: valueText(tool.description ?? ""),
    input_schema: tool.input_schema ?? tool.parameters ?? tool.format ?? {},
  });

/** The system prompt and prompt for one step of a Messages API request. */
export const claudeReplay = (body: {
  readonly system: ReadonlyArray<Block> | string;
  readonly tools: ReadonlyArray<Tool>;
  readonly messages: ReadonlyArray<Message>;
}) => {
  const system =
    typeof body.system === "string"
      ? body.system
      : body.system.map((block) => valueText(block.text)).join("\n\n");
  // As the API does: a deferred tool is visible once a ToolSearch result referenced it.
  const loaded = loadedByReference(body.messages);
  const tools = body.tools.filter((tool) => tool.defer_loading !== true || loaded.has(tool.name));
  const turns = body.messages.map((message) => {
    const content =
      typeof message.content === "string"
        ? message.content
        : message.content.map(claudeBlock).filter(Boolean).join("\n\n");
    return `<turn role="${message.role}">\n${content}\n</turn>`;
  });
  const prompt = [
    CLAUDE_PROTOCOL,
    "",
    "<tools>",
    ...tools.map(toolText),
    "</tools>",
    "",
    "<conversation>",
    ...turns,
    "</conversation>",
  ].join("\n");
  return { system, prompt };
};

/**
 * The first message as a Messages API response's content and stop reason: its text and tool calls,
 * or, when it ended the turn through the CLI's structured output, that reply.
 */
export const claudeContent = (
  blocks: ReadonlyArray<Readonly<Record<string, unknown>>>,
  structured: unknown,
  step: string,
) => {
  const said = blocks.flatMap((block) =>
    block.type === "text" && valueText(block.text).trim() !== ""
      ? [{ type: "text", text: valueText(block.text) }]
      : [],
  );
  const native = blocks.flatMap((block) =>
    block.type === "tool_use" && block.name !== "StructuredOutput"
      ? [
          {
            type: "tool_use",
            id: `toolu_cli_${step}_${valueText(block.id)}`,
            name: valueText(block.name),
            input: block.input ?? {},
          },
        ]
      : [],
  );
  const reply =
    native.length === 0 && structured !== undefined ? decodeReply(structured) : undefined;
  const written = (reply?.tool_calls ?? []).map((call, n) => {
    let input: unknown = {};
    try {
      input = JSON.parse(call.input);
    } catch {
      // A malformed input reaches the tool as an empty object, as a failed parse would.
    }
    return { type: "tool_use", id: `toolu_cli_${step}_${n}`, name: call.name, input };
  });
  const uses = [...native, ...written];
  const text =
    reply === undefined || reply.text.trim() === "" ? [] : [{ type: "text", text: reply.text }];
  return {
    content: [...said, ...text, ...uses],
    stop_reason: uses.length > 0 ? "tool_use" : "end_turn",
  };
};

const typeOf = (value: unknown) =>
  Array.isArray(value)
    ? "array"
    : value === null
      ? "null"
      : typeof value === "number"
        ? Number.isInteger(value)
          ? "integer"
          : "number"
        : typeof value;

/**
 * A tool the API declares gets inputs of its schema's types. Described in text, a model sometimes
 * writes an array, object, number or boolean as a JSON string; such a value is parsed back.
 */
export const coerceInput = (schema: unknown, input: unknown): unknown => {
  if (!isRecord(schema) || !isRecord(schema.properties) || !isRecord(input)) return input;
  const properties = schema.properties;
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => {
      const property = properties[key];
      const types = isRecord(property)
        ? [property.type].flat().filter((type): type is string => typeof type === "string")
        : [];
      if (typeof value !== "string" || types.length === 0 || types.includes("string")) {
        return [key, value];
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(value);
      } catch {
        return [key, value];
      }
      const type = typeOf(parsed);
      const fits = types.includes(type) || (type === "integer" && types.includes("number"));
      return [key, fits ? parsed : value];
    }),
  );
};

/** Tool calls with their inputs coerced to the schemas of the tools they name. */
export const withCoercedInputs = (content: ReadonlyArray<Block>, tools: ReadonlyArray<Tool>) =>
  content.map((block) => {
    if (block.type !== "tool_use") return block;
    const tool = tools.find((one) => one.name === block.name);
    return tool === undefined
      ? block
      : { ...block, input: coerceInput(tool.input_schema, block.input) };
  });

const itemText = (item: Block) =>
  Array.isArray(item.content)
    ? item.content.map((part: unknown) => (isRecord(part) ? valueText(part.text) : "")).join("\n")
    : valueText(item.content ?? item.text ?? "");

const codexTools = (input: ReadonlyArray<Block>) =>
  input.flatMap((item) =>
    item.type === "additional_tools" && Array.isArray(item.tools)
      ? item.tools.flatMap((namespace: unknown) =>
          isRecord(namespace) && Array.isArray(namespace.tools)
            ? namespace.tools.filter(
                (tool: unknown): tool is Tool => isRecord(tool) && typeof tool.name === "string",
              )
            : [],
        )
      : [],
  );

const codexItem = (item: Block): string => {
  switch (item.type) {
    case "message":
      return `<turn role="${valueText(item.role)}">\n${itemText(item)}\n</turn>`;
    case "function_call":
      return `<tool_call name="${valueText(item.name)}" id="${valueText(item.call_id)}">\n${valueText(item.arguments)}\n</tool_call>`;
    case "custom_tool_call":
      return `<tool_call name="${valueText(item.name)}" id="${valueText(item.call_id)}">\n${valueText(item.input)}\n</tool_call>`;
    case "function_call_output":
    case "custom_tool_call_output":
      return `<tool_result id="${valueText(item.call_id)}">\n${valueText(item.output)}\n</tool_result>`;
    default:
      // Tool lists go in <tools>; reasoning is the model's own.
      return "";
  }
};

/** The instructions and prompt for one step of a Responses API request. */
export const codexReplay = (body: {
  readonly instructions?: unknown;
  readonly input: ReadonlyArray<Block>;
}) => {
  const tools = codexTools(body.input);
  const freeform = tools.filter((tool) => tool.type === "custom").map((tool) => tool.name);
  const prompt = [
    PROTOCOL(freeform),
    "",
    "<tools>",
    ...tools.map(toolText),
    "</tools>",
    "",
    "<conversation>",
    ...body.input.map(codexItem).filter(Boolean),
    "</conversation>",
  ].join("\n");
  return { instructions: valueText(body.instructions ?? ""), prompt, freeform };
};

/** The reply as Responses output items. */
export const codexOutput = (
  reply: ReplayReply,
  step: string,
  freeform: ReadonlyArray<string>,
): Array<Block> => [
  ...(reply.text.trim() === ""
    ? []
    : [
        {
          type: "message",
          role: "assistant",
          content: [{ type: "output_text", text: reply.text }],
        },
      ]),
  ...reply.tool_calls.map((call, n) =>
    freeform.includes(call.name)
      ? {
          type: "custom_tool_call",
          call_id: `call_cli_${step}_${n}`,
          name: call.name,
          input: call.input,
        }
      : {
          type: "function_call",
          call_id: `call_cli_${step}_${n}`,
          name: call.name,
          arguments: call.input,
        },
  ),
];
