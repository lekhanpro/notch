import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpException,
  Post,
  type RawBodyRequest,
  Req,
} from '@nestjs/common';
import { ApiExcludeEndpoint, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Plan } from '@notch/shared/entitlements';
import { checkoutSchema } from '@notch/shared/validation';
import type { Request } from 'express';
import {
  CurrentTenant,
  Public,
  RequirePermission,
  type Tenant,
} from '../../common/access/access.decorators';
import { ZodPipe } from '../../common/zod.pipe';
import { BillingService } from './billing.service';

@ApiTags('billing')
@Controller()
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('workspaces/:workspaceId/billing')
  @RequirePermission('billing:read')
  @ApiOperation({ summary: 'Get plan, subscription status and usage' })
  overview(@CurrentTenant() tenant: Tenant) {
    return this.billing.overview(tenant);
  }

  @Post('workspaces/:workspaceId/billing/checkout')
  @RequirePermission('billing:manage')
  @HttpCode(200)
  @ApiOperation({ summary: 'Create a Stripe Checkout session' })
  checkout(
    @CurrentTenant() tenant: Tenant,
    @Body(new ZodPipe(checkoutSchema)) body: { plan: string },
  ) {
    return this.billing.checkout(tenant, body.plan as Plan);
  }

  @Post('workspaces/:workspaceId/billing/portal')
  @RequirePermission('billing:manage')
  @HttpCode(200)
  @ApiOperation({ summary: 'Create a Stripe customer portal session' })
  portal(@CurrentTenant() tenant: Tenant) {
    return this.billing.portal(tenant);
  }

  /** Authenticated by the Stripe signature instead of a session. */
  @Post('webhooks/stripe')
  @Public()
  @HttpCode(200)
  @ApiExcludeEndpoint()
  async webhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature?: string,
  ) {
    if (!signature || !request.rawBody) throw new BadRequestException('Missing signature');
    let event;
    try {
      event = this.billing.verifyEvent(request.rawBody, signature);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new BadRequestException('Invalid signature');
    }
    await this.billing.handleEvent(event);
    return { received: true };
  }
}
