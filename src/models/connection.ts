export type ConnectionType = 'ethernet' | 'wireless' | 'virtual'

export interface Connection {
  id: string
  /** Identifier of a Machine or NetworkSegment at one end of the connection. */
  sourceId: string
  /** Identifier of a Machine or NetworkSegment at the other end of the connection. */
  targetId: string
  type: ConnectionType
  /** Indicates whether traffic is currently permitted across this connection. */
  allowsCommunication: boolean
}
