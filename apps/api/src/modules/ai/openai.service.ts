import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { z } from 'zod';
import { env } from '../../common/env';

/** Must match the vector(1536) column of document_chunks. */
const DIMENSIONS = 1536;
const TIMEOUT_MS = 30_000;
// Stays well under the 8,191 token input limit of the embedding models.
const MAX_INPUT_CHARS = 16_000;

const embeddingResponse = z.object({
  data: z.array(z.object({ index: z.number(), embedding: z.array(z.number()).length(DIMENSIONS) })),
});
const chatResponse = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});

/** The two OpenAI calls Notch makes. Works with any server that speaks the same API. */
@Injectable()
export class OpenAiService {
  private readonly logger = new Logger(OpenAiService.name);

  readonly canEmbed = !!env.openaiApiKey;
  readonly canChat = !!env.openaiApiKey && !!env.openaiChatModel;

  async embed(texts: string[]): Promise<number[][]> {
    const { data } = await this.post('/embeddings', embeddingResponse, {
      model: env.openaiEmbeddingModel,
      dimensions: DIMENSIONS,
      input: texts.map((t) => t.slice(0, MAX_INPUT_CHARS) || ' '),
    });
    if (data.length !== texts.length) throw new BadGatewayException('Unexpected embedding count');
    return data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
  }

  async chat(system: string, user: string, json = false): Promise<string> {
    if (!this.canChat) {
      throw new ServiceUnavailableException({
        code: 'AI_NOT_CONFIGURED',
        message: 'Set OPENAI_API_KEY and OPENAI_CHAT_MODEL to use this feature',
      });
    }
    const { choices } = await this.post('/chat/completions', chatResponse, {
      model: env.openaiChatModel,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      ...(json && { response_format: { type: 'json_object' } }),
    });
    return choices[0]!.message.content;
  }

  private async post<T extends z.ZodType>(
    path: string,
    schema: T,
    body: Record<string, unknown>,
  ): Promise<z.output<T>> {
    try {
      const response = await fetch(env.openaiBaseUrl + path, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.openaiApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return schema.parse(await response.json());
    } catch (error) {
      this.logger.error(`${path} failed: ${error instanceof Error ? error.message : 'unknown'}`);
      throw new BadGatewayException({
        code: 'AI_FAILED',
        message: 'The AI provider did not answer',
      });
    }
  }
}
