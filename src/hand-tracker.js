import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

/**
 * Local offline webcam hand-tracking controller powered by MediaPipe HandLandmarker.
 * Tracks 1 hand, mirrors coordinates horizontally, computes scale-invariant thumb-index
 * pinch state with hysteresis, and draws a minimal skeleton overlay inside the PiP preview.
 */
export class WebcamHandTracker {
  constructor({ videoEl, canvasEl, statusEl, onUpdate }) {
    this.videoEl = videoEl;
    this.canvasEl = canvasEl;
    this.ctx = canvasEl ? canvasEl.getContext('2d') : null;
    this.statusEl = statusEl;
    this.onUpdate = onUpdate; // ({ active, ndcX, ndcY, pinching, justPinched, justReleased })
    this.landmarker = null;
    this.stream = null;
    this.running = false;
    this.lastVideoTime = -1;
    this.smoothX = 0;
    this.smoothY = 0;
    this.hasSmooth = false;
    this.pinching = false;
  }

  async ensureModel() {
    if (this.landmarker) return;
    if (this.statusEl) this.statusEl.textContent = '加载本地手势模型…';
    const vision = await FilesetResolver.forVisionTasks('./vendor/mediapipe/wasm');
    try {
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: './vendor/mediapipe/hand_landmarker.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.55,
        minHandPresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
      });
    } catch {
      // Fallback gracefully to CPU delegate on machines without WebGL2 compute support
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: './vendor/mediapipe/hand_landmarker.task',
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 1,
      });
    }
  }

  async start() {
    if (this.running) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('当前浏览器不支持摄像头 API（请用 localhost 或 HTTPS 打开）');
    }
    await this.ensureModel();
    if (this.statusEl) this.statusEl.textContent = '请求摄像头权限…';
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    });
    this.videoEl.srcObject = this.stream;
    await this.videoEl.play();
    this.running = true;
    this.hasSmooth = false;
    this.pinching = false;
    if (this.statusEl) this.statusEl.textContent = '追踪中 · 拇指食指捏合抓取';
  }

  stop() {
    this.running = false;
    this.pinching = false;
    this.hasSmooth = false;
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null;
    }
    if (this.ctx && this.canvasEl) {
      this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
    }
    if (this.onUpdate) {
      this.onUpdate({ active: false, ndcX: 0, ndcY: 0, pinching: false, justPinched: false, justReleased: false });
    }
  }

  tick(nowMs) {
    if (!this.running || !this.landmarker || !this.videoEl || this.videoEl.readyState < 2) return;
    if (this.videoEl.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.videoEl.currentTime;

    const result = this.landmarker.detectForVideo(this.videoEl, nowMs);
    const w = this.canvasEl.width;
    const h = this.canvasEl.height;
    this.ctx.clearRect(0, 0, w, h);

    if (!result.landmarks || result.landmarks.length === 0) {
      if (this.statusEl) this.statusEl.textContent = '未检测到手部，请置于镜头前';
      const wasPinching = this.pinching;
      this.pinching = false;
      this.onUpdate?.({ active: false, ndcX: this.smoothX, ndcY: this.smoothY, pinching: false, justPinched: false, justReleased: wasPinching });
      return;
    }

    const lm = result.landmarks[0];
    // Draw mirrored skeleton lines on PiP canvas
    this.ctx.strokeStyle = this.pinching ? 'rgba(94, 242, 194, 0.92)' : 'rgba(248, 193, 70, 0.85)';
    this.ctx.lineWidth = 2;
    this.ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
      const ax = (1.0 - lm[a].x) * w;
      const ay = lm[a].y * h;
      const bx = (1.0 - lm[b].x) * w;
      const by = lm[b].y * h;
      this.ctx.moveTo(ax, ay);
      this.ctx.lineTo(bx, by);
    }
    this.ctx.stroke();

    // Scale-invariant thumb-index pinch detection
    const wrist = lm[0];
    const midMCP = lm[9];
    const thumb = lm[4];
    const index = lm[8];
    const palmSize = Math.max(0.05, Math.hypot(midMCP.x - wrist.x, midMCP.y - wrist.y));
    const pinchDist = Math.hypot(index.x - thumb.x, index.y - thumb.y);
    const ratio = pinchDist / palmSize;

    const prevPinch = this.pinching;
    if (!this.pinching && ratio < 0.36) this.pinching = true;
    else if (this.pinching && ratio > 0.50) this.pinching = false;

    const justPinched = !prevPinch && this.pinching;
    const justReleased = prevPinch && !this.pinching;

    // Mirrored midpoint between thumb tip & index tip mapped to viewport NDC [-1..1]
    const rawX = 1.0 - (thumb.x + index.x) * 0.5;
    const rawY = (thumb.y + index.y) * 0.5;
    // Slight margin amplification so user doesn't need to stretch arms outside camera frame
    const ndcTargetX = Math.max(-1.0, Math.min(1.0, ((rawX - 0.5) * 1.45) * 2.0));
    const ndcTargetY = Math.max(-1.0, Math.min(1.0, -((rawY - 0.5) * 1.35) * 2.0));

    if (!this.hasSmooth) {
      this.smoothX = ndcTargetX;
      this.smoothY = ndcTargetY;
      this.hasSmooth = true;
    } else {
      const a = 0.42;
      this.smoothX += (ndcTargetX - this.smoothX) * a;
      this.smoothY += (ndcTargetY - this.smoothY) * a;
    }

    // Highlight pinch midpoint cursor dot
    const mx = rawX * w;
    const my = rawY * h;
    this.ctx.beginPath();
    this.ctx.arc(mx, my, this.pinching ? 9 : 6, 0, Math.PI * 2);
    this.ctx.fillStyle = this.pinching ? '#5ef2c2' : '#f8c146';
    this.ctx.fill();

    if (this.statusEl) {
      this.statusEl.textContent = this.pinching ? '捏合中 · 拉动解扣 / 拽布' : '张开移动 · 捏合抓取';
    }
    this.onUpdate?.({
      active: true,
      ndcX: this.smoothX,
      ndcY: this.smoothY,
      pinching: this.pinching,
      justPinched,
      justReleased,
    });
  }
}
