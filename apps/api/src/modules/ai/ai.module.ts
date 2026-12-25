import { Global, Module } from '@nestjs/common';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { OpenAiService } from './openai.service';
import { SearchIndex } from './search-index.service';

@Global()
@Module({
  controllers: [AiController],
  providers: [AiService, OpenAiService, SearchIndex],
  exports: [SearchIndex],
})
export class AiModule {}
