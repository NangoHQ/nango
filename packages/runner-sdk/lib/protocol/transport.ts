/** One endpoint of a bidirectional channel carrying complete JSON-RPC frames. */
export interface RpcTransport {
    // Queue a frame without waiting for the reply
    send(frame: string): void;
    // Register the peer's receiver.
    onFrame(receive: (frame: string) => Promise<void>): void;
    // Register a callback for when the channel closes. Nothing is delivered or sent afterwards.
    onClose(handle: (err: Error) => void): void;
}
