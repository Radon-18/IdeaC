import {z} from 'zod';
export const imageInput=z.object({action:z.literal('vision'),src:z.string().max(250000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/),context:z.string().max(2000).default('')});
export const imageAnswer=z.object({analysis:z.string().trim().min(1).max(480)});
