// Only @Tuple and @Derive(...) mean something in Rust.
declare function Injectable(): (target: Function) => void;

@Injectable()
class Service {}
