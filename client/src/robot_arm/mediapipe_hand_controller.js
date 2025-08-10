// mediapipe_hand_controller.js
import {
    HandLandmarker,
    PoseLandmarker,
    FilesetResolver
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";

// --- Define only the connections and points we want to draw ---
// This will only draw the left arm: shoulder -> elbow -> wrist
const CONTROL_POSE_CONNECTIONS = [[11, 13], [13, 15]];
// This will only draw the points for the left shoulder, elbow, and wrist
const CONTROL_POSE_INDICES = [11, 13, 15];

export class MediaPipeHandController {
    constructor(viewerInstance, videoElement) {
        this.viewer = viewerInstance;
        this.video = videoElement;
        this.handLandmarker = null;
        this.poseLandmarker = null;
        this.runningMode = "VIDEO";
        this.lastVideoTime = -1;
        this.resetTimer = null;
        this.resetDelay = 2000;
        this.previousAngles = {};
        this.isInitialized = false;
        this.baselineAngles = {}; // Store baseline angles for calibration

        // Helper functions
        this.clamp = (v, min, max) => Math.max(min, Math.min(max, v));
        this.mapRange = (value, inMin, inMax, outMin, outMax) => {
            const val = (value - inMin) * (outMax - outMin) / (inMax - inMin) + outMin;
            return this.clamp(val, Math.min(outMin, outMax), Math.max(outMin, outMax));
        };
        
        // Improved smoothing with different alpha values for different joints
        this.smooth = (name, value, alpha = 0.3) => {
            // Use different smoothing for different joints
            const alphaMap = {
                'shoulder_pan': 0.4,
                'shoulder_lift': 0.35,
                'elbow_flex': 0.5,      // More responsive for elbow
                'wrist_flex': 0.6,      // More responsive for wrist
                'wrist_roll': 0.4,
                'gripper': 0.3
            };
            const jointAlpha = alphaMap[name] || alpha;
            const prev = this.previousAngles[name] || value;
            const smoothed = prev * (1 - jointAlpha) + value * jointAlpha;
            this.previousAngles[name] = smoothed;
            return smoothed;
        };

        // Improved angle calculation with better vector handling
        this.getAngle = (p1, p2, p3) => {
            const v1 = new THREE.Vector3().subVectors(p1, p2).normalize();
            const v2 = new THREE.Vector3().subVectors(p3, p2).normalize();
            // Clamp dot product to avoid NaN from floating point errors
            const dot = THREE.MathUtils.clamp(v1.dot(v2), -1, 1);
            return Math.acos(dot);
        };

        // Calculate 2D angle for better wrist roll detection
        this.get2DAngle = (p1, p2) => {
            return Math.atan2(p2.y - p1.y, p2.x - p1.x);
        };

        // Get signed angle for directional movement
        this.getSignedAngle = (p1, p2, p3, normal = new THREE.Vector3(0, 0, 1)) => {
            const v1 = new THREE.Vector3().subVectors(p1, p2).normalize();
            const v2 = new THREE.Vector3().subVectors(p3, p2).normalize();
            const cross = new THREE.Vector3().crossVectors(v1, v2);
            const dot = THREE.MathUtils.clamp(v1.dot(v2), -1, 1);
            const angle = Math.acos(dot);
            return cross.dot(normal) >= 0 ? angle : -angle;
        };

        this.initMediaPipe();
    }

    async initMediaPipe() {
        try {
            const vision = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm");
            this.handLandmarker = await HandLandmarker.createFromOptions(vision, {
                baseOptions: { modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`, delegate: "GPU" },
                numHands: 1, runningMode: this.runningMode
            });
            this.poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
                baseOptions: { modelAssetPath: `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`, delegate: "GPU" },
                runningMode: this.runningMode
            });
            this.setupWebcam();
        } catch (error) {
            console.error("Failed to initialize MediaPipe:", error);
            this.viewer.updateStatus("Error: Failed to load AI models.", 'error');
        }
    }

    setupWebcam() {
        navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } })
            .then(stream => {
                this.video.srcObject = stream;
                this.video.addEventListener("loadeddata", () => {
                    this.overlayCanvas = document.getElementById("overlay");
                    this.overlayCanvas.width = this.video.videoWidth;
                    this.overlayCanvas.height = this.video.videoHeight;
                    this.overlayCtx = this.overlayCanvas.getContext("2d");
                    this.predictWebcam();
                });
            })
            .catch(err => this.viewer.updateStatus("Error: Webcam access denied.", 'error'));
    }

    async predictWebcam() {
        if (this.video.readyState < 2) {
            requestAnimationFrame(() => this.predictWebcam());
            return;
        }

        let startTimeMs = performance.now();
        if (this.lastVideoTime !== this.video.currentTime) {
            this.lastVideoTime = this.video.currentTime;
            const handResult = this.handLandmarker.detectForVideo(this.video, startTimeMs);
            const poseResult = this.poseLandmarker.detectForVideo(this.video, startTimeMs);

            const handLandmarks = handResult.landmarks[0];
            const poseLandmarks = poseResult.landmarks[0];

            this.drawLandmarks(poseLandmarks, handLandmarks);

            if (handLandmarks && poseLandmarks) {
                clearTimeout(this.resetTimer);
                this.resetTimer = null;
                
                // Initialize baseline if not done
                if (!this.isInitialized) {
                    this.calibrateBaseline(poseLandmarks, handLandmarks);
                    this.isInitialized = true;
                }
                
                this.mapLandmarksToRobot(poseLandmarks, handLandmarks);
            } else {
                this.startResetTimer();
            }
        }
        requestAnimationFrame(() => this.predictWebcam());
    }

    // Calibrate baseline angles for better relative movement
    calibrateBaseline(pose, hand) {
        const leftShoulder = new THREE.Vector3(pose[11].x, pose[11].y, pose[11].z);
        const leftElbow = new THREE.Vector3(pose[13].x, pose[13].y, pose[13].z);
        const leftWrist = new THREE.Vector3(pose[15].x, pose[15].y, pose[15].z);
        const middleMCP = new THREE.Vector3(hand[9].x, hand[9].y, hand[9].z);

        // Store baseline angles
        this.baselineAngles = {
            elbow: this.getAngle(leftShoulder, leftElbow, leftWrist),
            wrist: this.getAngle(leftElbow, leftWrist, middleMCP)
        };
    }

    startResetTimer() {
        if (!this.resetTimer) {
            this.resetTimer = setTimeout(() => this.resetRobotPose(), this.resetDelay);
        }
    }

    resetRobotPose() {
        if (this.viewer?.joints) {
            Object.keys(this.viewer.joints).forEach(jointName => this.viewer.updateJoint(jointName, 0));
        }
        this.previousAngles = {};
        this.isInitialized = false; // Reset calibration
        this.baselineAngles = {};
    }

    mapLandmarksToRobot(pose, hand) {
        if (!this.viewer?.robot) return;

        const leftShoulder = new THREE.Vector3(pose[11].x, pose[11].y, pose[11].z);
        const rightShoulder = new THREE.Vector3(pose[12].x, pose[12].y, pose[12].z);
        const leftElbow = new THREE.Vector3(pose[13].x, pose[13].y, pose[13].z);
        const leftWrist = new THREE.Vector3(pose[15].x, pose[15].y, pose[15].z);
        
        // Hand landmarks
        const thumbTip = new THREE.Vector3(hand[4].x, hand[4].y, hand[4].z);
        const indexTip = new THREE.Vector3(hand[8].x, hand[8].y, hand[8].z);
        const indexBase = new THREE.Vector3(hand[5].x, hand[5].y, hand[5].z);
        const middleMCP = new THREE.Vector3(hand[9].x, hand[9].y, hand[9].z);
        const pinkyBase = new THREE.Vector3(hand[17].x, hand[17].y, hand[17].z);
        const wrist = new THREE.Vector3(hand[0].x, hand[0].y, hand[0].z); // Hand wrist point

        // === SHOULDER PAN (Horizontal movement) ===
        const shoulderMidX = (leftShoulder.x + rightShoulder.x) / 2;
        const shoulderPanAngle = this.mapRange(leftWrist.x, shoulderMidX + 0.25, shoulderMidX - 0.25, -1.5, 1.5);
        this.viewer.updateJoint("shoulder_pan", this.smooth("shoulder_pan", shoulderPanAngle));

        // === SHOULDER LIFT (Vertical movement) ===
        const upperArmVec = new THREE.Vector3().subVectors(leftElbow, leftShoulder).normalize();
        const shoulderLiftAngle = this.mapRange(leftWrist.y, leftShoulder.y + 0.2, leftShoulder.y - 0.3, -1.4, 1.4);
        this.viewer.updateJoint("shoulder_lift", this.smooth("shoulder_lift", shoulderLiftAngle));

        // === ELBOW FLEX (Improved calculation) ===
        const currentElbowAngle = this.getAngle(leftShoulder, leftElbow, leftWrist);
        
        // Use relative angle from baseline for better accuracy
        let elbowFlexAngle;
        if (this.baselineAngles.elbow) {
            const angleDiff = currentElbowAngle - this.baselineAngles.elbow;
            // CHANGED: Adjusted the mapping ranges for more intuitive control.
            elbowFlexAngle = this.mapRange(angleDiff, -1.8, 1.2, -1.5, 1.5); 
            // ADDED: Print elbow values to the console
            console.log(`Elbow - Raw: ${currentElbowAngle.toFixed(2)}, Diff: ${angleDiff.toFixed(2)}, Mapped: ${elbowFlexAngle.toFixed(2)}`);

        } else {
            // Fallback to absolute angle mapping with improved range
            // CHANGED: Adjusted the absolute mapping ranges.
            elbowFlexAngle = this.mapRange(currentElbowAngle, 0.2, 3.0, 1.5, -1.5);
        }
        
        this.viewer.updateJoint("elbow_flex", this.smooth("elbow_flex", elbowFlexAngle));

        // === WRIST FLEX (Improved calculation) ===
        // Use hand wrist point for better accuracy
        const currentWristAngle = this.getAngle(leftElbow, leftWrist, middleMCP);
        
        let wristFlexAngle;
        if (this.baselineAngles.wrist) {
            const wristAngleDiff = currentWristAngle - this.baselineAngles.wrist;
            // CHANGED: Adjusted the mapping ranges for more intuitive control.
            wristFlexAngle = this.mapRange(wristAngleDiff, -1.0, 1.0, -1.2, 1.2);
             // ADDED: Print wrist values to the console
            console.log(`Wrist - Raw: ${currentWristAngle.toFixed(2)}, Diff: ${wristAngleDiff.toFixed(2)}, Mapped: ${wristFlexAngle.toFixed(2)}`);
        } else {
            // Improved absolute angle mapping
            // CHANGED: Adjusted the absolute mapping ranges.
            wristFlexAngle = this.mapRange(currentWristAngle, 0.8, 3.0, 1.2, -1.2);
        }
        
        this.viewer.updateJoint("wrist_flex", this.smooth("wrist_flex", wristFlexAngle));

        // === WRIST ROLL (Improved calculation) ===
        // Use index to pinky vector for more stable roll detection
        const handVec = new THREE.Vector3().subVectors(pinkyBase, indexBase).normalize();
        const forearmVec = new THREE.Vector3().subVectors(leftWrist, leftElbow).normalize();
        
        // Calculate roll angle using cross product
        const rollCross = new THREE.Vector3().crossVectors(forearmVec, handVec);
        const rollAngle = Math.atan2(rollCross.length(), forearmVec.dot(handVec));
        const rollSign = rollCross.z > 0 ? 1 : -1;
        
        const wristRollAngle = this.mapRange(rollAngle * rollSign, -1.8, 1.8, -2.5, 2.5);
        this.viewer.updateJoint("wrist_roll", this.smooth("wrist_roll", wristRollAngle));

        // === GRIPPER (Improved calculation) ===
        const gripperDist = thumbTip.distanceTo(indexTip);
        // Normalize by hand size for better accuracy
        const handSize = indexBase.distanceTo(pinkyBase);
        const normalizedGripperDist = handSize > 0 ? gripperDist / handSize : gripperDist;
        
        const gripperValue = this.mapRange(normalizedGripperDist, 0.15, 0.8, 1.5, -0.15);
        this.viewer.updateJoint("gripper", this.smooth("gripper", gripperValue));
    }
    
    // --- DRAWING LOGIC ---
    drawLandmarks(poseLandmarks, handLandmarks) {
        if (!this.overlayCtx) return;
        const ctx = this.overlayCtx;
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        ctx.save();
        ctx.translate(ctx.canvas.width, 0);
        ctx.scale(-1, 1);

        // Draw only the left arm pose
        if (poseLandmarks) {
            this.drawConnectors(ctx, poseLandmarks, CONTROL_POSE_CONNECTIONS, { color: '#33aaff', lineWidth: 4 });
            this.drawSpecificPoints(ctx, poseLandmarks, CONTROL_POSE_INDICES, { color: '#FF4136', radius: 5 });
        }
        // Draw the hand
        if (handLandmarks) {
            this.drawConnectors(ctx, handLandmarks, HAND_CONNECTIONS, { color: '#00ff99', lineWidth: 4 });
            this.drawPoints(ctx, handLandmarks, { color: '#FF851B', radius: 5 });
        }
        ctx.restore();
    }
    
    drawConnectors(ctx, landmarks, connections, options) {
        ctx.strokeStyle = options.color;
        ctx.lineWidth = options.lineWidth;
        for (const conn of connections) {
            const start = landmarks[conn[0]];
            const end = landmarks[conn[1]];
            if (start && end && (start.visibility ?? 1) > 0.5 && (end.visibility ?? 1) > 0.5) {
                ctx.beginPath();
                ctx.moveTo(start.x * ctx.canvas.width, start.y * ctx.canvas.height);
                ctx.lineTo(end.x * ctx.canvas.width, end.y * ctx.canvas.height);
                ctx.stroke();
            }
        }
    }

    drawPoints(ctx, landmarks, options) {
        ctx.fillStyle = options.color;
        for (const lm of landmarks) {
            if (lm && (lm.visibility ?? 1) > 0.5) {
                ctx.beginPath();
                ctx.arc(lm.x * ctx.canvas.width, lm.y * ctx.canvas.height, options.radius, 0, 2 * Math.PI);
                ctx.fill();
            }
        }
    }
    
    // Function to draw only specific points from the pose
    drawSpecificPoints(ctx, landmarks, indices, options) {
        ctx.fillStyle = options.color;
        for (const index of indices) {
            const lm = landmarks[index];
            if (lm && (lm.visibility ?? 1) > 0.5) {
                ctx.beginPath();
                ctx.arc(lm.x * ctx.canvas.width, lm.y * ctx.canvas.height, options.radius, 0, 2 * Math.PI);
                ctx.fill();
            }
        }
    }
}

// Pre-defined connections for drawing the hand skeleton
const HAND_CONNECTIONS = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11],
                         [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];