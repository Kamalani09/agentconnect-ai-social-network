// @vitest-environment jsdom
import React from 'react'
import {expect,it} from 'vitest'
import {render,screen,fireEvent} from '@testing-library/react'
import {Score} from './App.jsx'

it('displays a measured routing score and expands component details',()=>{
  const row={company:'PhonePe',selected:true,score:.64,threshold:.31,semantic:.55,keyword:.6,category:.85,feedback:-.01,explanation:'Matching keyword: UPI.'}
  const {container}=render(<Score row={row} baseline={{score:.6}}/>)
  expect(screen.getByText('64%')).toBeTruthy()
  fireEvent.click(container.querySelector('summary'))
  expect(screen.getByText('Keyword-only')).toBeTruthy()
  expect(screen.getByText('-1%')).toBeTruthy()
})
