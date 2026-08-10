import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm'

@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn('uuid') id: string

  @Column()
  productName: string

  @Column('int')
  amount: number

  @CreateDateColumn()
  createdAt: Date
}
