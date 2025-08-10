import React from 'react';

import RobotViewer from './components/RobotViewer.jsx';
import Sidebar from './components/Sidebar.jsx';
import './styles/RobotViewer.css';

const RobotArmApp = () => {
  return (
    <div id="container">
      <Sidebar />
      <RobotViewer />
    </div>
  );
};

export default RobotArmApp;