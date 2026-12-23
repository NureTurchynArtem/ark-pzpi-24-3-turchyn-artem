import { Body, Controller, HttpStatus, Post, Req, Res } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { Request, Response } from 'express';
import { Auth, CurrentUser } from '../auth/auth.decorators';
import { AuthUser } from '../auth/auth.types';
import { resolveLocale } from '../common/i18n/i18n';
import { RecognizeIntentDto } from './dto/recognize-intent.dto';
import { IntentsService, IntentView } from './intents.service';

@ApiTags('Розпізнавання запитів')
@Controller('intents')
export class IntentsController {
  constructor(private readonly intentsService: IntentsService) {}

  @Post()
  @Auth()
  @ApiOperation({
    summary:
      'Перетворити текст запиту на команду з каталогу (LLM або резервний ' +
      'алгоритм), оцінити ризик і визначити режим підтвердження',
  })
  @ApiCreatedResponse({ description: 'Команду створено' })
  @ApiUnprocessableEntityResponse({
    description: 'Запит не відповідає жодній дозволеній дії',
  })
  async recognize(
    @Body() dto: RecognizeIntentDto,
    @CurrentUser() user: AuthUser,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<IntentView> {
    const { intent, created } = await this.intentsService.recognize(
      dto,
      user,
      resolveLocale(request),
    );
    response.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return intent;
  }
}
