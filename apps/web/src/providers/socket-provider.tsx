'use client';

import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';

const SocketContext = createContext<Socket | null>(null);

export const useSocket = (): Socket | null => useContext(SocketContext);

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000';

/** One connection per signed-in page. Without it the app works, just not live. */
export function SocketProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    const connection = io(`${SOCKET_URL}/ws`, {
      withCredentials: true,
      transports: ['websocket'],
    });
    let retry: ReturnType<typeof setTimeout> | undefined;
    let accepted = false;
    connection.on('ready', () => {
      // Events may have been missed while the connection was down.
      if (accepted) void queryClient.invalidateQueries();
      accepted = true;
      setSocket(connection);
    });
    connection.on('disconnect', (reason) => {
      setSocket(null);
      // After losing one workspace the others stay live; without a session stop trying.
      if (reason === 'io server disconnect' && accepted) {
        accepted = false;
        retry = setTimeout(() => connection.connect(), 1000);
      }
    });
    connection.on('notification:new', ({ workspaceId }: { workspaceId: string }) => {
      void queryClient.invalidateQueries({ queryKey: [workspaceId, 'notifications'] });
    });
    return () => {
      clearTimeout(retry);
      connection.disconnect();
    };
  }, [queryClient]);

  return <SocketContext value={socket}>{children}</SocketContext>;
}
