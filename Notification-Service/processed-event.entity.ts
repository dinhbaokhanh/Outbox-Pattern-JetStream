import { Entity, PrimaryColumn, CreateDateColumn } from 'typeorm'

@Entity('processed_events')
export class ProcessedEvent {
  @PrimaryColumn()
  eventId: string // UNIQUE vì là primary key

  @CreateDateColumn()
  processedAt: Date
}
