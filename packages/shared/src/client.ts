import createClient, {
  type ClientOptions,
  type FetchOptions,
  type FetchResponse,
  type Middleware,
  type ParseAs,
} from "openapi-fetch";
import type {
  FilterKeys,
  HttpMethod,
  MediaType,
  PathsWithMethod,
  RequiredKeysOf,
} from "openapi-typescript-helpers";
import type { paths } from "./schema.js";

type Init<Path extends keyof paths, Method extends HttpMethod, As extends ParseAs> = Omit<
  FetchOptions<FilterKeys<paths[Path], Method>>,
  "parseAs"
> & { parseAs?: As };

type InitArgs<T> = RequiredKeysOf<T> extends never ? [init?: T] : [init: T];

type Data<Path extends keyof paths, Method extends HttpMethod, As extends ParseAs> = NonNullable<
  FetchResponse<
    paths[Path][Method & keyof paths[Path]] & Record<string | number, unknown>,
    { parseAs: As },
    MediaType
  >["data"]
>;

type Call<Method extends HttpMethod> = <
  Path extends PathsWithMethod<paths, Method>,
  As extends ParseAs = "json",
>(
  path: Path,
  ...init: InitArgs<Init<Path, Method, As>>
) => Promise<Data<Path, Method, As>>;

export interface ApiClient {
  GET: Call<"get">;
  POST: Call<"post">;
  PATCH: Call<"patch">;
  DELETE: Call<"delete">;
}

interface Options extends ClientOptions {
  onRequest: NonNullable<Middleware["onRequest"]>;
  toError: (answer: { response: Response; path: string; body: unknown }) => Error;
}

export const createApiClient = ({ onRequest, toError, ...options }: Options): ApiClient => {
  const client = createClient<paths>(options);
  client.use({ onRequest });

  const call = (method: "GET" | "POST" | "PATCH" | "DELETE") => {
    const send = client[method] as (
      path: string,
      init?: object,
    ) => Promise<{ data?: unknown; error?: unknown; response: Response }>;
    return async (path: string, init?: object) => {
      const { data, error, response } = await send(path, init);
      if (!response.ok) throw toError({ response, path, body: error });
      return data;
    };
  };

  return {
    GET: call("GET"),
    POST: call("POST"),
    PATCH: call("PATCH"),
    DELETE: call("DELETE"),
  } as ApiClient;
};
