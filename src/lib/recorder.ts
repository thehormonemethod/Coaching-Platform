/** Record a voice note in the browser. start() then stop() gives back an audio File. */
export class VoiceRecorder {
  private rec: MediaRecorder | null = null
  private chunks: Blob[] = []
  private stream: MediaStream | null = null
  startedAt = 0

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported(t)) ?? ''
    this.rec = new MediaRecorder(this.stream, type ? { mimeType: type } : undefined)
    this.chunks = []
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data)
    this.rec.start()
    this.startedAt = Date.now()
  }

  stop(): Promise<File | null> {
    return new Promise((resolve) => {
      if (!this.rec) return resolve(null)
      this.rec.onstop = () => {
        const mime = this.rec?.mimeType || 'audio/webm'
        const ext = mime.includes('mp4') ? 'm4a' : 'webm'
        this.stream?.getTracks().forEach((t) => t.stop())
        resolve(new File(this.chunks, `voice-note.${ext}`, { type: mime }))
      }
      this.rec.stop()
    })
  }

  cancel() { this.rec?.stop(); this.stream?.getTracks().forEach((t) => t.stop()); this.rec = null }
}
