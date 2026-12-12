import React from 'react'
import {createRoot} from 'react-dom/client'
import {QueryClient,QueryClientProvider} from '@tanstack/react-query'
import {BrowserRouter} from 'react-router-dom'
import {App} from './App.jsx'
import './style.css'

const client=new QueryClient({defaultOptions:{queries:{retry:false}}})
createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><BrowserRouter><App/></BrowserRouter></QueryClientProvider>)
