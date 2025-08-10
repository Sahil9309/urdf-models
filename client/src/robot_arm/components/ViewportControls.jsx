import React from 'react';

const ViewportControls = () => {
  return (
    <div id="help">
      <div className="help-title">Controls</div>
      <div className="help-item">
        <span className="help-key">Mouse</span>
        <span>Rotate view</span>
      </div>
      <div className="help-item">
        <span className="help-key">Wheel</span>
        <span>Zoom in/out</span>
      </div>
      <div className="help-item">
        <span className="help-key">R</span>
        <span>Reset camera</span>
      </div>
    </div>
  );
};

export default ViewportControls;