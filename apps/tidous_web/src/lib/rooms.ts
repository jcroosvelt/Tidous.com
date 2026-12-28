import type { Room, Track } from 'livekit-client';
import { api } from './api';
import { useQuery } from './query';
import { signal } from './store';

/** Ce que le serveur active : seuls ces écrans et boutons apparaissent. Le serveur revérifie tout. */
export type Modules = { video: boolean; live: boolean };

/** `undefined` tant que le serveur n'a pas répondu. */
export const useModules = (): Modules | undefined => useQuery('modules', () => api<Modules>('GET', '/v1/communication/config').catch(() => ({ video: false, live: false }))).data;

/** De quoi entrer dans une salle : l'adresse et un jeton court délivré par le serveur. */
export type RoomAccess = { id: string; url: string; token: string };

export const liveReasons: Record<string, string> = { minor: 'Une personne semble mineure', no_consent: 'Filmé sans consentement', violence: 'Violence', spam: 'Spam ou arnaque', copyright: 'Droit d’auteur', other: 'Autre raison' };

export type RoomState = {
  /** « media » si la caméra ou le micro sont refusés. */
  failure: 'network' | 'media' | null;
  closed: boolean;
  connecting: boolean;
  weak: boolean;
  /** Le navigateur attend un appui pour jouer le son. */
  needsSound: boolean;
  microphone: boolean;
  camera: boolean;
  local: Track | null;
  remote: Track | null;
  viewers: string[];
  messages: { from: string; body: string }[];
};

const initial: RoomState = { failure: null, closed: false, connecting: true, weak: false, needsSound: false, microphone: true, camera: true, local: null, remote: null, viewers: [], messages: [] };

/** Une connexion à une salle LiveKit : caméra, micro, réseau, messages. Seul fichier qui pilote le SDK. */
export class RoomSession {
  readonly state = signal<RoomState>(initial);
  private room: Room | null = null;
  private disposed = false;
  private front = true;

  private set(change: Partial<RoomState>): void {
    if (!this.disposed) this.state.set({ ...this.state.get(), ...change });
  }

  async connect(access: RoomAccess, publish: boolean): Promise<void> {
    let livekit: typeof import('livekit-client');
    try {
      // Chargé seulement à la première salle : le reste du site n'en paie pas le poids.
      livekit = await import('livekit-client');
    } catch {
      return this.set({ failure: 'network', connecting: false });
    }
    if (this.disposed) return;
    const { Room, RoomEvent, Track, ConnectionQuality } = livekit;
    const room = (this.room = new Room({ adaptiveStream: true, dynacast: true }));
    const refresh = () => {
      const local = [...room.localParticipant.videoTrackPublications.values()].find((p) => !p.isMuted)?.track ?? null;
      // La première image reçue : celle de l'autre personne, ou du créateur en direct.
      let remote: Track | null = null;
      for (const participant of room.remoteParticipants.values()) {
        remote ??= [...participant.videoTrackPublications.values()].find((p) => p.isSubscribed && !p.isMuted && p.track)?.track ?? null;
      }
      this.set({
        local,
        remote,
        viewers: [...room.remoteParticipants.values()].map((p) => p.identity),
        connecting: room.state === 'connecting' || room.state === 'reconnecting' || room.state === 'signalReconnecting',
        weak: room.localParticipant.connectionQuality === ConnectionQuality.Poor,
        needsSound: !room.canPlaybackAudio,
      });
    };
    for (const event of [
      RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected,
      RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished, RoomEvent.ConnectionStateChanged,
      RoomEvent.ConnectionQualityChanged, RoomEvent.AudioPlaybackStatusChanged,
    ] as const)
      room.on(event, refresh);
    room
      .on(RoomEvent.TrackSubscribed, (track) => {
        // Le son n'est joué que par un élément présent dans la page.
        if (track.kind === Track.Kind.Audio) document.body.append(track.attach());
        refresh();
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        if (track.kind === Track.Kind.Audio) for (const element of track.detach()) element.remove();
        refresh();
      })
      .on(RoomEvent.DataReceived, (payload, participant) => {
        // Seul le serveur écrit dans la salle : un message venant d'un participant est ignoré.
        if (participant) return;
        const { from, body } = JSON.parse(new TextDecoder().decode(payload)) as { from: string; body: string };
        this.set({ messages: [...this.state.get().messages, { from, body }].slice(-100) });
      })
      .on(RoomEvent.Disconnected, () => this.set({ closed: true, local: null, remote: null }));
    try {
      await room.connect(access.url, access.token);
    } catch {
      return this.set({ failure: 'network', connecting: false });
    }
    if (this.disposed) return void room.disconnect();
    if (publish) {
      try {
        await room.localParticipant.setMicrophoneEnabled(true);
        await room.localParticipant.setCameraEnabled(true);
      } catch {
        this.set({ failure: 'media' });
      }
      // Le micro ou la caméra ont pu s'ouvrir après qu'on a quitté la salle.
      if (this.disposed) return void room.disconnect();
    }
    refresh();
  }

  async toggleMicrophone(): Promise<void> {
    const microphone = !this.state.get().microphone;
    this.set({ microphone });
    await this.room?.localParticipant.setMicrophoneEnabled(microphone).catch(() => this.set({ failure: 'media' }));
  }

  async toggleCamera(): Promise<void> {
    const camera = !this.state.get().camera;
    this.set({ camera });
    await this.room?.localParticipant.setCameraEnabled(camera).catch(() => this.set({ failure: 'media' }));
  }

  async flipCamera(): Promise<void> {
    const publication = [...(this.room?.localParticipant.videoTrackPublications.values() ?? [])][0];
    if (!publication?.videoTrack) return;
    this.front = !this.front;
    await publication.videoTrack.restartTrack({ facingMode: this.front ? 'user' : 'environment' }).catch(() => this.set({ failure: 'media' }));
  }

  startSound(): void {
    void this.room?.startAudio().catch(() => {});
  }

  dispose(): void {
    this.disposed = true;
    for (const participant of this.room?.remoteParticipants.values() ?? []) {
      for (const publication of participant.audioTrackPublications.values()) for (const element of publication.track?.detach() ?? []) element.remove();
    }
    void this.room?.disconnect();
  }
}
