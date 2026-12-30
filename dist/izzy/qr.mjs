// Optional KQvKR lookup. See bench/qr for construction and verification.
import {bytes,digest} from './qr-reader.mjs'
import {createProbe} from './qr-probe.mjs'
import {load,unpack} from './packed.mjs'

export const decode=stream=>unpack(stream,bytes,digest,'KQvKR')
const table=await load('qr-table.bin',decode).catch(()=>undefined)
export const available=!!table
export const probe=createProbe(table)
