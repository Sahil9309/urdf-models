// src/robot_arm/components/RobotViewer.jsx

import React, { useEffect, useRef } from 'react';
import WebcamOverlay from './WebcamOverlay';
import ViewportControls from './ViewportControls';
import { ProfessionalURDFViewer } from '../../urdf_script.js'; // <-- Changed here

const RobotViewer = () => {
  const viewportRef = useRef(null);
  const urdfCanvasRef = useRef(null);

  useEffect(() => {
    if (viewportRef.current && urdfCanvasRef.current) {
      window.viewer = new ProfessionalURDFViewer();
      window.viewer.loadSOARM100();
    }
  }, []);

  return (
    <div id="viewport" ref={viewportRef}>
      <canvas id="urdfCanvas" ref={urdfCanvasRef} />
      <WebcamOverlay />
      <ViewportControls />
    </div>
  );
};

export default RobotViewer;