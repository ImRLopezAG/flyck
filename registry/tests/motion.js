// These tests assert the targets handed to Flyck. Timer and native ref behavior live in flyck's motion suite.
export function motionHosts(createElement, View) {
  return {
    Motion: {
      View: ({ present = true, ...props }) => (present ? createElement(View, props) : null),
    },
    motionPresets: { fade: { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } } },
  };
}
