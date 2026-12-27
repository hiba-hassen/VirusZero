import type { Connection } from './connection'
import type { Machine } from './machine'

export type TopologyType = 'bus' | 'star' | 'ring' | 'mesh' | 'tree' | 'hybrid'

export type NetworkSegmentType = 'bus' | 'backbone' | 'virtual'

export interface NetworkSegment {
  id: string
  name: string
  type: NetworkSegmentType
}

export interface Network {
  id: string
  name: string
  topology: TopologyType
  machines: Machine[]
  segments: NetworkSegment[]
  connections: Connection[]
}
