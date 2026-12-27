import handler from '../../maritime-worker.js';
import {privateFeed} from './feed-boundary.mjs';
export default privateFeed(handler,['/fintraffic/ais']);
