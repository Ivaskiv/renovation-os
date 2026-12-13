import { handle } from './core.ts'

// verify_jwt = true: only signed-in users reach this; the function reads nothing from the database.
Deno.serve(request => handle(request))
