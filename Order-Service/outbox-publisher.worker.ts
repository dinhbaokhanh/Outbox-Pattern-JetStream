import { Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { IsNull, Repository } from 'typeorm'
import { connect, NatsConnection, JSONCodec, JetStreamClient } from 'nats'
import { OutboxEvent } from './outbox-event.entity'

@Injectable()
export class OutboxPublisherWorker implements OnModuleInit {
  private readonly logger = new Logger(OutboxPublisherWorker.name)
  private nc: NatsConnection | null = null
  private js: JetStreamClient | null = null
  private codec = JSONCodec()

  constructor(
    @InjectRepository(OutboxEvent)
    private outboxRepo: Repository<OutboxEvent>
  ) {}

  async onModuleInit() {
    // Không block startup nếu NATS đang tắt — retry tự động
    this.tryConnect()
    setInterval(() => this.publishPending(), 2000)
  }

  private async tryConnect() {
    try {
      this.nc = await connect({ servers: 'localhost:4222' })
      const jsm = await this.nc.jetstreamManager()

      // Tạo stream nếu chưa có
      await jsm.streams
        .add({ name: 'ORDERS', subjects: ['order.*'] })
        .catch(() => {})

      this.js = this.nc.jetstream()
      this.logger.log('Connected to NATS JetStream')

      // Theo dõi nếu NATS bị ngắt → reset để vòng poll tự reconnect
      this.nc.closed().then(() => {
        this.logger.warn(
          'NATS connection closed, will reconnect on next poll...'
        )
        this.nc = null
        this.js = null
      })
    } catch (err) {
      this.logger.warn('NATS unavailable, will retry on next poll...')
      this.nc = null
      this.js = null
    }
  }

  private async publishPending() {
    if (!this.js) {
      await this.tryConnect()
      return
    }

    const pending = await this.outboxRepo.find({
      where: { publishedAt: IsNull() },
      take: 20,
    })

    for (const event of pending) {
      try {
        await this.js.publish(
          event.eventType,
          this.codec.encode({
            eventId: event.id,
            ...event.payload,
          })
        )
        event.publishedAt = new Date()
        await this.outboxRepo.save(event)
        this.logger.log(`Published ${event.eventType} (${event.id})`)
      } catch (err) {
        this.logger.error(`Publish failed for ${event.id}, will retry`, err)
        // Reset connection — sẽ reconnect ở vòng poll tiếp theo
        this.js = null
        this.nc = null
      }
    }
  }
}
