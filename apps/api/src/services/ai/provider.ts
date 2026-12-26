import { GoogleGenAI, type Content, type FunctionDeclaration, type Part, Type } from '@google/genai';

export interface AiToolDeclaration {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<
      string,
      {
        type: 'string' | 'number' | 'boolean' | 'array';
        description: string;
        enum?: string[];
        items?: { type: 'string' | 'number' | 'boolean' };
      }
    >;
    required?: string[];
  };
}

export interface AiChatTurnMessage {
  role: 'user' | 'model';
  parts: Array<Record<string, unknown>>;
}

export interface AiProviderResponse {
  text: string;
  functionCalls: Array<{ name: string; args: Record<string, unknown> }>;
  rawModelParts?: Array<Record<string, unknown>>;
}

export interface AiProvider {
  generateTurn(params: {
    systemInstruction: string;
    contents: AiChatTurnMessage[];
    tools: AiToolDeclaration[];
    signal?: AbortSignal;
  }): Promise<AiProviderResponse>;
}

function mapSchemaType(t: string): Type {
  switch (t) {
    case 'number':
      return Type.NUMBER;
    case 'boolean':
      return Type.BOOLEAN;
    case 'array':
      return Type.ARRAY;
    default:
      return Type.STRING;
  }
}

export class GeminiAiProvider implements AiProvider {
  private readonly ai: GoogleGenAI;
  private readonly model: string;

  constructor(apiKey: string, model = 'gemini-2.5-flash') {
    this.ai = new GoogleGenAI({ apiKey });
    this.model = model;
  }

  async generateTurn(params: {
    systemInstruction: string;
    contents: AiChatTurnMessage[];
    tools: AiToolDeclaration[];
    signal?: AbortSignal;
  }): Promise<AiProviderResponse> {
    const functionDeclarations: FunctionDeclaration[] = params.tools.map((t) => ({
      name: t.name,
      description: t.description,
      parameters: {
        type: Type.OBJECT,
        properties: Object.fromEntries(
          Object.entries(t.parameters.properties).map(([k, v]) => [
            k,
            {
              type: mapSchemaType(v.type),
              description: v.description,
              ...(v.enum ? { enum: v.enum } : {}),
              ...(v.items ? { items: { type: mapSchemaType(v.items.type) } } : {}),
            },
          ])
        ),
        ...(t.parameters.required ? { required: t.parameters.required } : {}),
      },
    }));

    const contents: Content[] = params.contents.map((c) => ({
      role: c.role,
      parts: c.parts as Part[],
    }));

    const response = await this.ai.models.generateContent({
      model: this.model,
      contents,
      config: {
        systemInstruction: params.systemInstruction,
        tools: [{ functionDeclarations }],
        abortSignal: params.signal,
      },
    });

    const rawParts = (response.candidates?.[0]?.content?.parts || []) as Array<
      Record<string, unknown>
    >;
    const textFromParts = rawParts
      .filter((p) => typeof p.text === 'string' && !p.thought)
      .map((p) => String(p.text))
      .join('')
      .trim();

    const functionCalls = (response.functionCalls || []).map((fc) => ({
      name: fc.name || '',
      args: (fc.args || {}) as Record<string, unknown>,
    }));

    return {
      text: textFromParts || (functionCalls.length === 0 ? (response.text || '').trim() : ''),
      functionCalls: functionCalls.filter((fc) => Boolean(fc.name)),
      rawModelParts: rawParts,
    };
  }
}
