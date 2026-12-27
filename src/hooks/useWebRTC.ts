import { useEffect, useRef, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import cookie from "js-cookie";
import { SERVER_URL, TOKEN_NAME } from 'utils/constants';
import Video, {
  Room,
  LocalVideoTrack,
  LocalAudioTrack,
  RemoteParticipant,
  RemoteTrack,
  RemoteAudioTrack,
  RemoteVideoTrack,
  LocalParticipant,
  CreateLocalTrackOptions
} from 'twilio-video';

interface UseTwilioVideoProps {
  userId?: string;
  orgId?: string;
  // Used to register this client's display name/photo with the signaling
  // server, so OTHER participants (who only ever see this user's raw Twilio
  // identity — their userId) can render a proper name/avatar for them.
  displayName?: string;
  avatarImage?: string;
  onIncomingCall?: (callerInfo: any) => void;
  onCallEnded?: () => void;
}

export type CallType = 'audio' | 'video';
const hasValidToken = (value?: string) => Boolean(value && value !== "undefined" && value !== "null");

// Name used for the published screen-share track so we can tell it apart
// from the regular camera track on both the local and remote side.
const SCREEN_SHARE_TRACK_NAME = 'screen-share';
const isScreenShareTrack = (track: { name?: string } | null | undefined) =>
  track?.name === SCREEN_SHARE_TRACK_NAME;

export type ScreenShareFailureReason = 'not-in-call' | 'wrong-call-type' | 'unsupported' | 'denied' | 'unknown';
export interface ScreenShareResult {
  ok: boolean;
  reason?: ScreenShareFailureReason;
}

export interface RemoteParticipantInfo {
  id: string; // Twilio identity, which is this user's userId/orgId
  name: string;
  image?: string;
  hasVideo: boolean;
  isScreenSharing: boolean;
}

export interface InviteToCallResult {
  ok: boolean;
  error?: string;
}

interface IncomingCallPayload {
  from?: any;
  callerInfo?: any;
  callType?: CallType;
  roomName?: string;
}

// Key format for the dynamic per-participant DOM container maps below.
const containerKey = (participantId: string, kind: 'video' | 'screen') => `${participantId}:${kind}`;

export const useTwilioVideo = ({ userId, orgId, displayName, avatarImage, onIncomingCall, onCallEnded }: UseTwilioVideoProps) => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isCalling, setIsCalling] = useState(false);
  const [inCall, setInCall] = useState(false);
  const [currentCallType, setCurrentCallType] = useState<CallType>('audio');
  const [connectionQuality, setConnectionQuality] = useState<'good' | 'poor' | 'disconnected'>('good');
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [localVideoReady, setLocalVideoReady] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [remoteParticipants, setRemoteParticipants] = useState<RemoteParticipantInfo[]>([]);
  const [screenShareSupported] = useState(
    () => typeof navigator !== 'undefined' && Boolean((navigator.mediaDevices as any)?.getDisplayMedia)
  );

  const room = useRef<Room | null>(null);
  const localVideoTrack = useRef<LocalVideoTrack | null>(null);
  const localAudioTrack = useRef<LocalAudioTrack | null>(null);
  const screenTrack = useRef<LocalVideoTrack | null>(null);

  const remoteAudio = useRef<HTMLDivElement | null>(null); // shared sink for every remote participant's audio
  const localVideo = useRef<HTMLDivElement | null>(null);

  // Dynamic per-participant video containers, populated by the UI via
  // `registerParticipantVideoRef` as tiles mount/unmount in the grid.
  const videoContainers = useRef<Map<string, HTMLDivElement>>(new Map());
  // Tracks that arrived before their tile's container had mounted yet.
  const pendingTracks = useRef<Map<string, RemoteVideoTrack>>(new Map());
  // The track currently (meant to be) showing in each container, regardless
  // of whether it's actually attached right now. Lets a container that gets
  // unexpectedly unmounted/remounted (e.g. by a future layout change) just
  // re-attach on mount instead of silently going blank forever — the exact
  // failure mode that caused an already-connected participant's video to
  // disappear when the grid's structure changed around them.
  const attachedTracks = useRef<Map<string, RemoteVideoTrack>>(new Map());
  // Memoized per-(participant, kind) ref callbacks, so the same DOM
  // container's ref identity stays stable across re-renders instead of
  // React needlessly detaching/reattaching it every time.
  const videoRefCallbacks = useRef<Map<string, (el: HTMLDivElement | null) => void>>(new Map());
  // Best-known display name/photo per participant identity, seeded either
  // by us inviting them (we already have it from the follow list) or by the
  // one-time get-room-participants lookup done on joining a room.
  const participantMeta = useRef<Map<string, { name: string; image?: string }>>(new Map());

  const currentRoomName = useRef<string | null>(null);
  const currentTargetUserId = useRef<string | null>(null);
  const pendingOutgoingCall = useRef<{ roomName: string; callType: CallType } | null>(null);

  const normalizeIncomingCall = useCallback((payload: IncomingCallPayload) => {
    const caller = payload?.from || payload?.callerInfo || payload || {};
    const callType = payload?.callType || caller?.callType || 'audio';
    const roomName = payload?.roomName || caller?.roomName || null;

    return {
      from: {
        ...caller,
        userId: caller?.userId || caller?.id,
        name: caller?.name || caller?.userName || 'Unknown',
      },
      callType,
      roomName,
    };
  }, []);

  const actorId = orgId || userId;

  const assertCallEnabled = useCallback(() => {
    const token = cookie.get(TOKEN_NAME);
    if (!actorId || !hasValidToken(token)) {
      throw new Error('Calling is unavailable. Please sign in again.');
    }
    return token;
  }, [actorId]);

  useEffect(() => {
    const token = cookie.get(TOKEN_NAME);
    if (!actorId || !hasValidToken(token)) {
      setIsConnected(false);
      setSocket(null);
      return;
    }

    const authorization = `Bearer ${token}`;
    const socketInstance = io(`${SERVER_URL}/call`, {
      query: { user_id: actorId },
      auth: { token: authorization, Authorization: authorization, orgId },
      extraHeaders: { Authorization: authorization },
      transportOptions: {
        polling: {
          extraHeaders: { Authorization: authorization },
        },
      },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
    });

    socketInstance.on('connect', () => {
      setIsConnected(true);
      socketInstance.emit('register', { userId: actorId, orgId, name: displayName, image: avatarImage });
    });

    socketInstance.on('connect_error', (error) => {
      console.error('✗ Socket connection error:', error.message);
      setIsConnected(false);
    });

    socketInstance.on('disconnect', (reason) => {
      setIsConnected(false);
    });

    setSocket(socketInstance);

    return () => {
      socketInstance.disconnect();
    };
  }, [actorId, orgId, displayName, avatarImage]);

  // Socket event handlers
  useEffect(() => {
    if (!socket) return;

    socket.on('incoming-call', (payload: IncomingCallPayload) => {
      const { from, callType, roomName } = normalizeIncomingCall(payload);
      if (!from?.userId || !roomName) {
        console.error('✗ Invalid incoming call payload:', payload);
        return;
      }

      if (from?.name) {
        participantMeta.current.set(from.userId, { name: from.name, image: from.image });
      }

      setCurrentCallType(callType);
      onIncomingCall?.({ ...from, callType, roomName });
      (window as any).__pendingTwilioCall = { from, callType, roomName };
    });

    socket.on('call-accepted', async ({ roomName, acceptedBy }) => {
      setIsCalling(false);
      const pendingCall = pendingOutgoingCall.current;
      if (!pendingCall || pendingCall.roomName !== roomName || room.current) {
        setInCall(Boolean(room.current));
        return;
      }

      try {
        await connectToRoom(roomName, pendingCall.callType);
      } catch (error) {
        console.error('✗ Error joining accepted call:', error);
        endCall();
      }
    });

    socket.on('call-rejected', ({ rejectedBy }) => {
      // Only tear down the whole call UI if we're not already in an
      // established call — a declined invite while a group call is already
      // in progress shouldn't end the call for everyone still on it.
      if (!room.current) {
        endCall();
        alert('Call was rejected');
      }
    });

    socket.on('call-ended', ({ roomName, endedBy }) => {
      endCall();
      onCallEnded?.();
    });

    return () => {
      socket.off('incoming-call');
      socket.off('call-accepted');
      socket.off('call-rejected');
      socket.off('call-ended');
    };
  }, [socket, onIncomingCall, onCallEnded, normalizeIncomingCall]);

  const getAccessToken = async (roomName: string): Promise<string> => {
    return new Promise((resolve, reject) => {
      if (!socket) {
        reject(new Error('Socket not connected'));
        return;
      }

      socket.emit('get-video-token',
        { userId: actorId, roomName },
        (response: any) => {
          if (response.success && response.token) {
            resolve(response.token);
          } else {
            console.error('✗ Failed to get token:', response.error);
            reject(new Error(response.error || 'Failed to get token'));
          }
        }
      );
    });
  };

  const ensureSocketConnected = useCallback(async () => {
    if (!socket) {
      throw new Error('Call socket is not initialized');
    }

    if (socket.connected) {
      return socket;
    }

    await new Promise<void>((resolve, reject) => {
      const handleConnect = () => {
        cleanup();
        resolve();
      };

      const handleError = (error: Error) => {
        cleanup();
        reject(error);
      };

      const cleanup = () => {
        socket.off('connect', handleConnect);
        socket.off('connect_error', handleError);
      };

      socket.on('connect', handleConnect);
      socket.on('connect_error', handleError);
      socket.connect();
    });

    return socket;
  }, [socket]);

  // Attaches a video track into a specific DOM container, replacing
  // whatever was there before. Used for local preview and per-participant
  // remote video/screen tiles — each of these containers is exclusively
  // owned by exactly one track at a time.
  const attachVideoTrack = useCallback((track: RemoteVideoTrack | LocalVideoTrack, container: HTMLDivElement | null) => {
    if (!container) return;
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }
    const videoElement = track.attach();
    videoElement.style.width = '100%';
    videoElement.style.height = '100%';
    videoElement.style.objectFit = 'cover';
    container.appendChild(videoElement);
  }, []);

  // Attaches an audio track into the shared audio sink WITHOUT clearing it
  // first — multiple remote participants' audio elements need to coexist
  // there simultaneously. Each track's own element(s) are removed
  // individually on unsubscribe via track.detach().
  const attachAudioTrack = useCallback((track: RemoteAudioTrack | LocalAudioTrack, container: HTMLDivElement | null) => {
    if (!container) return;
    const audioElement = track.attach();
    audioElement.autoplay = true;
    container.appendChild(audioElement);
  }, []);

  useEffect(() => {
    if (localVideoTrack.current && localVideo.current && inCall && currentCallType === 'video') {
      attachVideoTrack(localVideoTrack.current, localVideo.current);
    }
  }, [localVideoReady, inCall, currentCallType, attachVideoTrack]);

  // Called by the UI (as a ref callback) whenever a participant tile's
  // video/screen container mounts or unmounts. Handles three cases:
  // 1. A track was already subscribed before the tile existed (pendingTracks).
  // 2. The container is a genuinely fresh mount for a fresh subscription —
  //    handleTrack below attaches directly, this is a no-op.
  // 3. The container was unexpectedly unmounted/remounted while its track
  //    was already live and attached elsewhere (attachedTracks) — reattach
  //    immediately instead of leaving it blank.
  const registerParticipantVideoRef = useCallback((participantId: string, kind: 'video' | 'screen') => {
    const key = containerKey(participantId, kind);
    const existing = videoRefCallbacks.current.get(key);
    if (existing) return existing;

    const callback = (el: HTMLDivElement | null) => {
      if (el) {
        videoContainers.current.set(key, el);
        const pending = pendingTracks.current.get(key);
        if (pending) {
          attachVideoTrack(pending, el);
          pendingTracks.current.delete(key);
        } else {
          const alreadyLive = attachedTracks.current.get(key);
          if (alreadyLive) {
            attachVideoTrack(alreadyLive, el);
          }
        }
      } else {
        videoContainers.current.delete(key);
      }
    };

    videoRefCallbacks.current.set(key, callback);
    return callback;
  }, [attachVideoTrack]);

  const upsertRemoteParticipant = useCallback((id: string, patch: Partial<RemoteParticipantInfo>) => {
    setRemoteParticipants((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      if (idx === -1) {
        const meta = participantMeta.current.get(id);
        return [
          ...prev,
          {
            id,
            name: meta?.name || 'Participant',
            image: meta?.image,
            hasVideo: false,
            isScreenSharing: false,
            ...patch,
          },
        ];
      }
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  }, []);

  const removeRemoteParticipant = useCallback((id: string) => {
    setRemoteParticipants((prev) => prev.filter((p) => p.id !== id));
    videoContainers.current.delete(containerKey(id, 'video'));
    videoContainers.current.delete(containerKey(id, 'screen'));
    pendingTracks.current.delete(containerKey(id, 'video'));
    pendingTracks.current.delete(containerKey(id, 'screen'));
    attachedTracks.current.delete(containerKey(id, 'video'));
    attachedTracks.current.delete(containerKey(id, 'screen'));
    videoRefCallbacks.current.delete(containerKey(id, 'video'));
    videoRefCallbacks.current.delete(containerKey(id, 'screen'));
  }, []);

  // Refreshes display name/photo for everyone currently in the room, for
  // participants we didn't personally invite (so have no cached metadata
  // for). Cheap enough to call on join and whenever an unrecognized
  // identity shows up — call volumes here are small.
  const refreshParticipantMeta = useCallback((roomName: string) => {
    if (!socket) return;
    socket.emit('get-room-participants', { roomName }, (response: any) => {
      if (!response?.success || !Array.isArray(response.participants)) return;
      let changed = false;
      response.participants.forEach((p: { userId: string; name?: string; image?: string }) => {
        if (p.name) {
          participantMeta.current.set(p.userId, { name: p.name, image: p.image });
          changed = true;
        }
      });
      if (changed) {
        setRemoteParticipants((prev) =>
          prev.map((entry) => {
            const meta = participantMeta.current.get(entry.id);
            return meta ? { ...entry, name: meta.name, image: meta.image ?? entry.image } : entry;
          })
        );
      }
    });
  }, [socket]);

  const handleParticipant = useCallback((participant: RemoteParticipant) => {
    const id = participant.identity;
    upsertRemoteParticipant(id, {});

    if (!participantMeta.current.has(id)) {
      // Unknown participant (we didn't invite them) — go fetch their info.
      if (currentRoomName.current) {
        refreshParticipantMeta(currentRoomName.current);
      }
    }

    const handleTrack = (track: RemoteTrack, subscribing: boolean) => {
      if (track.kind === 'video') {
        const isScreen = isScreenShareTrack(track);
        const kind: 'video' | 'screen' = isScreen ? 'screen' : 'video';
        const key = containerKey(id, kind);

        if (subscribing) {
          const container = videoContainers.current.get(key);
          if (container) {
            attachVideoTrack(track as RemoteVideoTrack, container);
          } else {
            pendingTracks.current.set(key, track as RemoteVideoTrack);
          }
          attachedTracks.current.set(key, track as RemoteVideoTrack);
          upsertRemoteParticipant(id, isScreen ? { isScreenSharing: true } : { hasVideo: true });
        } else {
          track.detach().forEach((el) => el.remove());
          pendingTracks.current.delete(key);
          attachedTracks.current.delete(key);
          upsertRemoteParticipant(id, isScreen ? { isScreenSharing: false } : { hasVideo: false });
        }
      } else if (track.kind === 'audio') {
        if (subscribing) {
          attachAudioTrack(track as RemoteAudioTrack, remoteAudio.current);
        } else {
          track.detach().forEach((el) => el.remove());
        }
      }
    };

    participant.tracks.forEach((publication) => {
      if (publication.isSubscribed && publication.track) {
        handleTrack(publication.track, true);
      }
    });

    participant.on('trackSubscribed', (track) => handleTrack(track, true));
    participant.on('trackUnsubscribed', (track) => handleTrack(track, false));
  }, [attachVideoTrack, attachAudioTrack, upsertRemoteParticipant, refreshParticipantMeta]);

  const connectToRoom = async (roomName: string, callType: CallType) => {
    try {

      const token = await getAccessToken(roomName);

      const createLocalTracksOptions: any = {
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: callType === 'video' ? {
          width: 1280,
          height: 720,
          frameRate: 24,
        } : false,
      };

      const localTracks = await Video.createLocalTracks(createLocalTracksOptions);

      localTracks.forEach((track) => {
      if (track.kind === 'video') {
        localVideoTrack.current = track as LocalVideoTrack;
      } else if (track.kind === 'audio') {
        localAudioTrack.current = track as LocalAudioTrack;
      }
    });

      const connectedRoom = await Video.connect(token, {
      name: roomName,
      tracks: localTracks,
      audio: true,
      video: callType === 'video',
      networkQuality: {
        local: 1,
        remote: 1,
      },
    });

    room.current = connectedRoom;
    currentRoomName.current = roomName;

    if (localVideoTrack.current && localVideo.current) {
      attachVideoTrack(localVideoTrack.current, localVideo.current);
    }

    connectedRoom.participants.forEach(handleParticipant);
    refreshParticipantMeta(roomName);

      connectedRoom.on('participantConnected', handleParticipant);

      connectedRoom.on('participantDisconnected', (participant) => {
        removeRemoteParticipant(participant.identity);
      });

      connectedRoom.on('disconnected', (room) => {
        room.localParticipant.tracks.forEach((publication) => {
          if (publication.track) {
            if (publication.track.kind === 'audio' || publication.track.kind === 'video') {
              publication.track.stop();
            }
          }
        });
      });

      connectedRoom.localParticipant.on('networkQualityLevelChanged', (level) => {
        if (level >= 3) {
          setConnectionQuality('good');
        } else if (level >= 1) {
          setConnectionQuality('poor');
        } else {
          setConnectionQuality('disconnected');
        }
      });

      socket?.emit('joined-room', { roomName });

      setInCall(true);
      setIsCalling(false);

      setTimeout(() => setLocalVideoReady(prev => !prev), 100);

      return connectedRoom;
    } catch (error) {
      console.error('✗ Error connecting to room:', error);
      throw error;
    }
  };

  const startCall = async (
    targetUserId: string,
    targetUserName: string,
    callInitiatorName: string,
    callType: CallType = 'audio',
    callInitiatorImage?: string
  ) => {
    try {
      assertCallEnabled();
      setIsCalling(true);
      await ensureSocketConnected();
      setCurrentCallType(callType);
      setIsVideoEnabled(callType === 'video');
      currentTargetUserId.current = targetUserId;

      const roomName = `room_${actorId}_${targetUserId}_${Date.now()}`;
      currentRoomName.current = roomName;
      pendingOutgoingCall.current = { roomName, callType };

      socket?.emit('call-user', {
        targetUserId,
        callerInfo: {
          userId: actorId,
          name: callInitiatorName,
          image: callInitiatorImage,
        },
        callType,
        roomName,
      });
    } catch (error) {
      console.error('✗ Error starting call:', error);
      pendingOutgoingCall.current = null;
      setIsCalling(false);
      throw error;
    }
  };

  // Rings someone into a call already in progress. Requires currently being
  // in a call (video only — see the currentCallType guard). The target's
  // name/image are cached locally right away since we already have them
  // (they came from the follow/following picker), so their tile is labeled
  // correctly even before the get-room-participants round trip.
  const inviteToCall = useCallback(async (
    targetUserId: string,
    targetName: string,
    inviterName: string,
    targetImage?: string,
    inviterImage?: string,
  ): Promise<InviteToCallResult> => {
    if (!room.current || !currentRoomName.current) {
      return { ok: false, error: 'You need to be in a call to add someone to it' };
    }
    if (currentCallType !== 'video') {
      return { ok: false, error: 'Adding people is only available on video calls' };
    }
    if (!socket) {
      return { ok: false, error: 'Not connected' };
    }

    participantMeta.current.set(targetUserId, { name: targetName, image: targetImage });

    return new Promise((resolve) => {
      let settled = false;
      const settle = (result: InviteToCallResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        resolve(result);
      };

      // Safety net: if the server ever fails to ack for any reason (a bug,
      // a dropped connection, etc.), don't leave the caller's "inviting..."
      // state spinning forever.
      const timeoutId = setTimeout(() => {
        settle({ ok: false, error: 'Timed out — please try again' });
      }, 15000);

      socket.emit('invite-to-call', {
        targetUserId,
        inviterInfo: {
          userId: actorId,
          name: inviterName,
          image: inviterImage,
        },
        roomName: currentRoomName.current,
      }, (response: any) => {
        if (response?.success) {
          settle({ ok: true });
        } else {
          settle({ ok: false, error: response?.error || 'Could not add them to the call' });
        }
      });
    });
  }, [socket, currentCallType, actorId]);

  const acceptCall = async () => {
    try {
      assertCallEnabled();
      await ensureSocketConnected();
      const pendingCall = (window as any).__pendingTwilioCall;
      if (!pendingCall) {
        throw new Error('No pending call');
      }

      const { from, callType, roomName } = pendingCall;

      setCurrentCallType(callType || 'audio');
      setIsVideoEnabled(callType === 'video');
      currentTargetUserId.current = from.userId;
      currentRoomName.current = roomName;

      socket?.emit('accept-call', {
        callerUserId: from.userId,
        roomName,
      });

      await connectToRoom(roomName, callType);

      delete (window as any).__pendingTwilioCall;
    } catch (error) {
      console.error('✗ Error accepting call:', error);
      throw error;
    }
  };

  const rejectCall = () => {
    const pendingCall = (window as any).__pendingTwilioCall;
    if (pendingCall) {
      const { from, roomName } = pendingCall;

      socket?.emit('reject-call', {
        callerUserId: from.userId,
        roomName,
      });

      delete (window as any).__pendingTwilioCall;
    }
  };

  const toggleVideo = async () => {
    if (!localVideoTrack.current) {
      console.warn('⚠ No local video track to toggle');
      return false;
    }

    const enabled = !localVideoTrack.current.isEnabled;

    if (enabled) {
      localVideoTrack.current.enable();
    } else {
      localVideoTrack.current.disable();
    }

    setIsVideoEnabled(enabled);
    return enabled;
  };

  const toggleAudio = () => {
    if (!localAudioTrack.current) {
      console.warn('⚠ No local audio track to toggle');
      return false;
    }

    const enabled = !localAudioTrack.current.isEnabled;

    if (enabled) {
      localAudioTrack.current.enable();
    } else {
      localAudioTrack.current.disable();
    }

    setIsAudioEnabled(enabled);
    return enabled;
  };

  // Stops the local screen-capture track and unpublishes it from the room.
  // Also used as the handler for the browser's native "Stop sharing" control.
  const stopScreenShare = useCallback(() => {
    if (screenTrack.current) {
      if (room.current) {
        try {
          room.current.localParticipant.unpublishTrack(screenTrack.current);
        } catch (error) {
          console.error('✗ Error unpublishing screen share track:', error);
        }
      }
      screenTrack.current.stop();
      screenTrack.current = null;
    }
    setIsScreenSharing(false);
  }, []);

  const startScreenShare = useCallback(async (): Promise<ScreenShareResult> => {
    if (!room.current) {
      console.warn('⚠ Cannot start screen share: not currently in a call');
      return { ok: false, reason: 'not-in-call' };
    }

    if (currentCallType !== 'video') {
      console.warn('⚠ Screen share is only available during video calls');
      return { ok: false, reason: 'wrong-call-type' };
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      // Expected on most mobile browsers (iOS Safari, most mobile Chrome/Android
      // for regular websites) — not a bug, just unsupported there.
      return { ok: false, reason: 'unsupported' };
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 15 },
        audio: false,
      } as any);

      const [mediaStreamTrack] = displayStream.getVideoTracks();
      if (!mediaStreamTrack) {
        return { ok: false, reason: 'unknown' };
      }

      const newScreenTrack = new Video.LocalVideoTrack(mediaStreamTrack, {
        name: SCREEN_SHARE_TRACK_NAME,
        logLevel: 'off',
      } as any);

      await room.current.localParticipant.publishTrack(newScreenTrack);
      screenTrack.current = newScreenTrack;
      setIsScreenSharing(true);

      // Fires when the user stops sharing via the browser's own
      // "Stop sharing" button rather than our in-app control.
      mediaStreamTrack.addEventListener('ended', () => {
        stopScreenShare();
      });

      return { ok: true };
    } catch (error: any) {
      // NotAllowedError covers both permission-denied and the user
      // dismissing the picker — neither is worth logging as an error.
      if (error?.name !== 'NotAllowedError') {
        console.error('✗ Error starting screen share:', error);
      }
      return { ok: false, reason: error?.name === 'NotAllowedError' ? 'denied' : 'unknown' };
    }
  }, [currentCallType, stopScreenShare]);

  const toggleScreenShare = useCallback(async (): Promise<ScreenShareResult> => {
    if (isScreenSharing) {
      stopScreenShare();
      return { ok: true };
    }
    return startScreenShare();
  }, [isScreenSharing, startScreenShare, stopScreenShare]);

  const endCall = () => {

    if (room.current) {
      room.current.disconnect();
      room.current = null;
    }

    if (localVideoTrack.current) {
      localVideoTrack.current.stop();
      localVideoTrack.current = null;
    }

    if (localAudioTrack.current) {
      localAudioTrack.current.stop();
      localAudioTrack.current = null;
    }

    if (screenTrack.current) {
      screenTrack.current.stop();
      screenTrack.current = null;
    }

    if (localVideo.current) {
      while (localVideo.current.firstChild) {
        localVideo.current.removeChild(localVideo.current.firstChild);
      }
    }
    if (remoteAudio.current) {
      while (remoteAudio.current.firstChild) {
        remoteAudio.current.removeChild(remoteAudio.current.firstChild);
      }
    }

    videoContainers.current.clear();
    pendingTracks.current.clear();
    attachedTracks.current.clear();
    videoRefCallbacks.current.clear();
    participantMeta.current.clear();
    setRemoteParticipants([]);

    setInCall(false);
    setIsCalling(false);
    setCurrentCallType('audio');
    setConnectionQuality('good');
    setIsVideoEnabled(true);
    setIsAudioEnabled(true);
    setIsScreenSharing(false);
    pendingOutgoingCall.current = null;
    delete (window as any).__pendingTwilioCall;

  };

  const endCallAndNotify = () => {

    const roomName = currentRoomName.current;
    const targetUserId = currentTargetUserId.current;

    if (roomName) {
      socket?.emit('end-call', {
        roomName,
        targetUserId,
      });

      socket?.emit('left-room', { roomName });
    }

    endCall();

    currentRoomName.current = null;
    currentTargetUserId.current = null;
  };

  return {
    isConnected,
    isCalling,
    inCall,
    currentCallType,
    connectionQuality,
    isVideoEnabled,
    isAudioEnabled,
    isScreenSharing,
    screenShareSupported,
    remoteParticipants,
    startCall,
    inviteToCall,
    acceptCall,
    rejectCall,
    endCall: endCallAndNotify,
    toggleVideo,
    toggleAudio,
    toggleScreenShare,
    remoteAudio,
    localVideo,
    registerParticipantVideoRef,
  };
};