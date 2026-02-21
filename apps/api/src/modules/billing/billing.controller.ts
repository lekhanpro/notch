import {
  Controller,
  Get,
  Post,
  Param,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { BillingService } from './billing.service';
import { AuthenticatedGuard } from '../../common/guards/authenticated.guard';
import { RbacGuard } from '../../common/guards/rbac.guard';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';

@ApiTags('Billing')
@Controller('workspaces/:workspaceId/billing')
@UseGuards(AuthenticatedGuard, RbacGuard)
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Post('checkout')
  @RequirePermission('billing:manage')
  @ApiOperation({ summary: 'Create a Stripe Checkout session' })
  async createCheckout(
    @Req() req: any,
    @Param('workspaceId') workspaceId: string,
  ) {
    const url = await this.billingService.createCheckoutSession(
      workspaceId,
      req.session.userId,
    );
    return { url };
  }

  @Post('portal')
  @RequirePermission('billing:manage')
  @ApiOperation({ summary: 'Create a Stripe Customer Portal session' })
  async createPortal(@Param('workspaceId') workspaceId: string) {
    const url = await this.billingService.createPortalSession(workspaceId);
    return { url };
  }

  @Get('plans')
  @ApiOperation({ summary: 'Get available plans' })
  async getPlans() {
    return this.billingService.getPlans();
  }

  @Get('subscription')
  @RequirePermission('billing:read')
  @ApiOperation({ summary: 'Get current subscription details' })
  async getSubscription(@Param('workspaceId') workspaceId: string) {
    return this.billingService.getSubscription(workspaceId);
  }

  @Get('usage')
  @RequirePermission('billing:read')
  @ApiOperation({ summary: 'Get current usage metrics' })
  async getUsage(@Param('workspaceId') workspaceId: string) {
    return this.billingService.getUsage(workspaceId);
  }
}
