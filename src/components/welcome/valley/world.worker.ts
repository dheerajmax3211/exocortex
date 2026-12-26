import { buildSky, buildWorld } from './world'

export interface WorldRequest { strokes: number; sky: number }
export type WorldReply = ReturnType<typeof buildWorld> & { sky: ReturnType<typeof buildSky> }

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<WorldRequest>) => void) | null
  postMessage: (reply: WorldReply, transfer: Transferable[]) => void
}

scope.onmessage = (e) => {
  const reply: WorldReply = { ...buildWorld(e.data.strokes), sky: buildSky(e.data.sky) }
  const arrays = [reply.strokes, reply.solid, reply.sky]
    .flatMap((part) => Object.values(part) as unknown[])
    .filter((v): v is Float32Array<ArrayBuffer> => v instanceof Float32Array)
  scope.postMessage(reply, arrays.map((a) => a.buffer))
}
