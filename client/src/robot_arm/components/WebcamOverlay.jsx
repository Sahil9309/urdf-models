import React, { useEffect, useRef } from 'react';

const WebcamOverlay = () => {
  const webcamRef = useRef(null);
  const overlayRef = useRef(null);

  useEffect(() => {
    if (webcamRef.current && overlayRef.current) {
      // The MediaPipeHandController will handle the webcam setup
      // This component just provides the DOM elements
    }
  }, []);

  return (
    <>
      <video id="webcam" ref={webcamRef} autoPlay playsInline />
      <canvas id="overlay" ref={overlayRef} />
    </>
  );
};

export default WebcamOverlay;