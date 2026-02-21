"use client";

import { useEffect, useCallback } from "react";
import { useSocketContext } from "@/providers/socket-provider";

type SocketEventHandler = (...args: unknown[]) => void;

export function useSocket(event: string, handler: SocketEventHandler) {
  const { socket } = useSocketContext();

  useEffect(() => {
    if (!socket) return;

    socket.on(event, handler);

    return () => {
      socket.off(event, handler);
    };
  }, [socket, event, handler]);

  const emit = useCallback(
    (emitEvent: string, data?: unknown) => {
      if (socket) {
        socket.emit(emitEvent, data);
      }
    },
    [socket]
  );

  return { emit };
}

export function useSocketEmit() {
  const { socket } = useSocketContext();

  const emit = useCallback(
    (event: string, data?: unknown) => {
      if (socket) {
        socket.emit(event, data);
      }
    },
    [socket]
  );

  return { emit };
}
