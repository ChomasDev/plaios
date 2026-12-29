import React from "react";
import type { Relay } from "../src/relay.js";
import type { MicrofrontendProps } from "@plaios/microfrontend";

export default class PublicRelay extends React.Component<{ relay: Relay; page: MicrofrontendProps }> {
  render() {
    return <span>{this.props.relay.channel}</span>;
  }
}
