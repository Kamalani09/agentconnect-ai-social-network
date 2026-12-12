import {defineConfig} from '@playwright/test'

export default defineConfig({
  testDir:'./e2e',timeout:90000,use:{
    baseURL:process.env.E2E_URL??'http://localhost:5173',
    channel:process.env.PLAYWRIGHT_CHANNEL??'chrome',
    viewport:{width:1440,height:1000},
  },
})
