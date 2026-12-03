import Admin from "../admin.js"
import Parent from "../parent.js"
import Student from "../student.js"
import Teacher from "../teacher.js"

import { ROLES } from "./enums.js"

export function schoolCreation(name, role) {
  if (!ROLES.includes(role))
    throw new Error("please verify the role of this user")

  // const admin = eval(`${new Admin(name)}`)
  // let admin = undefined

  switch (role) {
    case ROLES[0]:
      const a = this.admins.push(new Admin(name))
      break
    case ROLES[1]:
      this.teachers.push(new Teacher(name))
      break
    case ROLES[2]:
      this.students.push(new Student(name))
      break
    case ROLES[3]:
      this.parents.push(new Parent(name))
      break
  }
}


export function getAnAdmin(name){
  
      const admin = this.admins
          .find(admin=>
              admin.name.toLowerCase()
              ===
              name.toLowerCase())
  
  
      if(admin === undefined){
          console.error(`Error:
             this admin does not exist `)
          return ''
      }
      return admin
  }