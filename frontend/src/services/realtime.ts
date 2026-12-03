import { io } from 'socket.io-client'

export const realtime = io({
  path: '/socket.io',
  autoConnect: false,
  withCredentials: true,
})
