import { Controller, Post, Body } from '@nestjs/common'
import { OrdersService } from './orders.service'

@Controller('orders')
export class OrdersController {
  constructor(private ordersService: OrdersService) {}

  @Post()
  create(@Body() dto: { productName: string; amount: number }) {
    return this.ordersService.createOrder(dto.productName, dto.amount)
  }
}
