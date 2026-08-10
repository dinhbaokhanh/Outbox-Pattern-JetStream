const { connect, JSONCodec } = require('nats')

async function main() {
  const nc = await connect({ servers: 'localhost:4222' })
  const jc = JSONCodec()
  const js = nc.jetstream()

  const payload = {
    eventId: 'test-dup-1',
    orderId: 'order-x',
    productName: 'Widget',
  }

  for (let i = 1; i <= 3; i++) {
    await js.publish('order.created', jc.encode(payload))
    console.log(`Published #${i}: eventId=${payload.eventId}`)
  }

  await nc.drain()
}

main().catch(console.error)
