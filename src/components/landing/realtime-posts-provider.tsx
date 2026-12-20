"use client";

import { useState, useEffect, useRef, useCallback, useSyncExternalStore, type ReactNode } from "react";
import { createRealtimeClient, type SealedLiveQuery } from "@neon/realtime/client";
import { RealtimeProvider, useLiveQuery } from "@neon/realtime-react";
import type { PostRecord } from "./memory-board";

let realtimeReady = false;
function subscribeRealtimeMount(onStoreChange: () => void): () => void {
  if (realtimeReady) return () => {};
  // Defer past React StrictMode's instant dev mount->unmount check so throwaway WebSockets aren't aborted mid-handshake
  const timer = setTimeout(() => {
    realtimeReady = true;
    onStoreChange();
  }, 60);
  return () => clearTimeout(timer);
}
const getRealtimeClientSnapshot = () => realtimeReady;
const getRealtimeServerSnapshot = () => false;

interface RealtimePostsProviderProps {
  children: ReactNode;
  sealedQuery?: SealedLiveQuery<PostRecord> | null;
  onLivePosts?: (posts: readonly PostRecord[]) => void;
}

function LiveQueryListener({
  sealedQuery,
  onLivePosts,
}: {
  sealedQuery: SealedLiveQuery<PostRecord>;
  onLivePosts: (posts: readonly PostRecord[]) => void;
}) {
  const refreshQuery = useCallback(async () => {
    const res = await fetch("/api/realtime/posts", { method: "POST" });
    if (!res.ok) throw new Error("Failed to renew live posts query");
    return (await res.json()) as SealedLiveQuery<PostRecord>;
  }, []);

  const { data, error } = useLiveQuery(sealedQuery, { refreshQuery });
  const onLivePostsRef = useRef(onLivePosts);

  useEffect(() => {
    onLivePostsRef.current = onLivePosts;
  }, [onLivePosts]);

  useEffect(() => {
    if (data) {
      onLivePostsRef.current?.(data);
    }
  }, [data]);

  if (error) {
    console.warn("Neon Realtime notice:", error);
  }

  return null;
}

export function RealtimePostsProvider({
  children,
  sealedQuery,
  onLivePosts,
}: RealtimePostsProviderProps) {
  const isMounted = useSyncExternalStore(
    subscribeRealtimeMount,
    getRealtimeClientSnapshot,
    getRealtimeServerSnapshot
  );

  const [client] = useState(() => {
    const url = process.env.NEXT_PUBLIC_NEON_REALTIME_URL;
    if (!url) return null;
    try {
      return createRealtimeClient({ url });
    } catch (err) {
      console.warn("Could not initialize Realtime client:", err);
      return null;
    }
  });

  if (!isMounted || !client || !sealedQuery || !onLivePosts) {
    return <>{children}</>;
  }

  return (
    <RealtimeProvider client={client}>
      <LiveQueryListener sealedQuery={sealedQuery} onLivePosts={onLivePosts} />
      {children}
    </RealtimeProvider>
  );
}
