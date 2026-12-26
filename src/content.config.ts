import { defineCollection } from 'astro:content';

import { songLoader, songSchema } from '#inits/content';

export const collections = {
  songs: defineCollection({ loader: songLoader, schema: songSchema }),
};
