import React, { useState } from 'react';

const Sidebar = () => {
  const [urdfFile, setUrdfFile] = useState(null);
  const [meshFiles, setMeshFiles] = useState([]);
  const [status, setStatus] = useState('');

  const handleUrdfUpload = (event) => {
    const file = event.target.files[0];
    setUrdfFile(file);
  };

  const handleMeshUpload = (event) => {
    const files = Array.from(event.target.files);
    setMeshFiles(files);
  };

  const handleLoadRobot = () => {
    if (window.viewer) {
      window.viewer.loadRobot();
    }
  };

  return (
    <div id="sidebar">
      <div id="header">
        <h1>URDF Viewer</h1>
        <p>Professional Robot Visualizer</p>
      </div>

      <div id="controls">
        <div className="section">
          <div className="section-title">Load Robot</div>

          <div className="file-input-group">
            <label>URDF File</label>
            <div className="file-input-wrapper" id="urdfWrapper">
              <input 
                type="file" 
                id="urdfInput" 
                accept=".urdf,.xml"
                onChange={handleUrdfUpload}
              />
              <div className="file-input-text">
                <strong>Click to select</strong> or drag URDF file here
              </div>
            </div>
          </div>

          <div className="file-input-group">
            <label>Mesh Files (Optional)</label>
            <div className="file-input-wrapper" id="meshWrapper">
              <input 
                type="file" 
                id="meshInput" 
                accept=".stl,.dae,.obj,.ply" 
                multiple
                onChange={handleMeshUpload}
              />
              <div className="file-input-text">
                <strong>Click to select</strong> mesh files or drag here
              </div>
            </div>
          </div>

          <button 
            id="loadButton" 
            disabled={!urdfFile} 
            onClick={handleLoadRobot}
          >
            <span id="loadButtonText">Load Robot</span>
          </button>

          <div id="status">{status}</div>
        </div>

        {/* View Options Section */}
        <ViewOptions />

        {/* Joint Controls Section */}
        <JointControls />
      </div>
    </div>
  );
};

const ViewOptions = () => {
  return (
    <div className="section">
      <div className="section-title">View Options</div>
      <div className="checkbox-group">
        <CheckboxItem id="showAxes" label="Show Joint Axes" defaultChecked />
        <CheckboxItem id="wireframe" label="Wireframe Mode" />
        <CheckboxItem id="showGrid" label="Show Grid" defaultChecked />
        <CheckboxItem id="autoRotate" label="Auto Rotate" />
      </div>
    </div>
  );
};

const CheckboxItem = ({ id, label, defaultChecked }) => (
  <div className="checkbox-item">
    <input type="checkbox" id={id} defaultChecked={defaultChecked} />
    <label htmlFor={id}>{label}</label>
  </div>
);

const JointControls = () => {
  return (
    <div className="section" id="jointSection" style={{ display: 'none' }}>
      <div className="section-title">Joint Controls</div>
      <div id="jointControls" />
    </div>
  );
};

export default Sidebar;